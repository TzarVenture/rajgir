import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AdminService, type AdminActor } from '../src/modules/admin/admin.service';
import { reserveCategoryPlaces } from '../src/modules/runners/race-capacity';

/**
 * Race categories live in the race_categories table: registration enforces their capacity and
 * open/closed state, the public list reports places left, and a category in use cannot be deleted.
 */

const actor: AdminActor = { id: 'admin-1', email: 'staff@example.com', role: 'ORGANIZER' };

/** Transaction stand-in for reserveCategoryPlaces: one category row and a registration count. */
function fakeTx(category: { distance: string; capacity: number; is_active: boolean } | null, used: number) {
  const locks: string[] = [];
  const tx: any = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      locks.push(strings.join('?'));
      return category ? [category] : [];
    },
    runnerRegistration: { count: async () => used },
  };
  return { tx, locks };
}

describe('category capacity', () => {
  it('locks the category row before counting', async () => {
    const { tx, locks } = fakeTx({ distance: '10 KM', capacity: 100, is_active: true }, 10);
    await reserveCategoryPlaces(tx, 'cat-1');
    assert.match(locks[0], /FOR UPDATE/);
  });

  it('allows registrations up to capacity, then refuses with places left', async () => {
    await reserveCategoryPlaces(fakeTx({ distance: '10 KM', capacity: 100, is_active: true }, 99).tx, 'cat-1');
    await assert.rejects(reserveCategoryPlaces(fakeTx({ distance: '10 KM', capacity: 100, is_active: true }, 100).tx, 'cat-1'), (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.match(String((err.getResponse() as { message: string }).message), /10 KM is full/);
      return true;
    });
    // A bulk add of 5 when 3 places are left is refused as a whole.
    await assert.rejects(reserveCategoryPlaces(fakeTx({ distance: '5 KM', capacity: 50, is_active: true }, 47).tx, 'cat-2', 5), (err: unknown) => {
      assert.match(String(((err as ConflictException).getResponse() as { message: string }).message), /Only 3 places left/);
      return true;
    });
  });

  it('refuses paused and deleted categories', async () => {
    await assert.rejects(reserveCategoryPlaces(fakeTx({ distance: '10 KM', capacity: 100, is_active: false }, 0).tx, 'cat-1'), BadRequestException);
    await assert.rejects(reserveCategoryPlaces(fakeTx(null, 0).tx, 'cat-x'), BadRequestException);
  });
});

describe('late-entry pass', () => {
  /** A closed category plus late-entry appeals the transaction can read and update. */
  function closedTx(appeals: Array<{ id: string; userId: string; categoryId: string; status: string; expiresAt: Date }>) {
    const { tx } = fakeTx({ distance: '10 KM', capacity: 100, is_active: false }, 10);
    tx.runnerLateAppeal = {
      findFirst: async ({ where }: any) =>
        appeals.find((a) => a.categoryId === where.categoryId && a.status === where.status && a.expiresAt > where.expiresAt.gt && where.OR.some((o: any) => o.userId === a.userId)) ?? null,
      update: async ({ where, data }: any) => Object.assign(appeals.find((a) => a.id === where.id)!, data),
    };
    return tx;
  }

  it('gives exactly one entry: it is used up when the place is reserved', async () => {
    const appeals = [{ id: 'ap-1', userId: 'u1', categoryId: 'cat-1', status: 'APPROVED', expiresAt: new Date(Date.now() + 86_400_000) }];
    await reserveCategoryPlaces(closedTx(appeals), 'cat-1', 1, new Date(), { userId: 'u1' });
    assert.equal(appeals[0].status, 'USED');
    // Registering again (e.g. after a revoke) needs a new appeal.
    await assert.rejects(reserveCategoryPlaces(closedTx(appeals), 'cat-1', 1, new Date(), { userId: 'u1' }), BadRequestException);
  });

  it('is not used when the race is open (no pass needed)', async () => {
    const appeals = [{ id: 'ap-2', userId: 'u2', categoryId: 'cat-1', status: 'APPROVED', expiresAt: new Date(Date.now() + 86_400_000) }];
    const { tx } = fakeTx({ distance: '10 KM', capacity: 100, is_active: true }, 10);
    await reserveCategoryPlaces(tx, 'cat-1', 1, new Date(), { userId: 'u2' });
    assert.equal(appeals[0].status, 'APPROVED');
  });
});

function fakePrisma(categories: any[], registrationsByCategory: Record<string, number>) {
  const deleted: string[] = [];
  const prisma: any = {
    deleted,
    eventCategoryConfig: {
      count: async () => categories.length,
      findMany: async () =>
        categories.map((c) => ({ ...c, _count: { registrations: registrationsByCategory[c.id] ?? 0 } })),
      delete: async ({ where }: { where: { id: string } }) => {
        deleted.push(where.id);
        return categories.find((c) => c.id === where.id);
      },
    },
    runnerRegistration: { count: async ({ where }: { where: { raceCategoryId: string } }) => registrationsByCategory[where.raceCategoryId] ?? 0 },
    auditLog: { create: async ({ data }: any) => data, count: async () => 0 },
  };
  return prisma;
}

const cat = (id: string, distance: string, capacity: number, isActive = true) => ({
  id,
  distance,
  title: distance,
  fee: 500,
  minAge: 10,
  startTime: '06:00',
  cutoffMinutes: 90,
  capacity,
  isTimed: true,
  isActive,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('race categories in the admin and public lists', () => {
  it('the public list has open categories only, longest first, with places left', async () => {
    const prisma = fakePrisma([cat('a', '5 KM', 100), cat('b', '35 KM', 10), cat('c', '2 KM', 50, false)], { a: 40, b: 10 });
    const list = await new AdminService(prisma).listPublicEventCategories();
    assert.deepEqual(
      list.map((c: any) => [c.distance, c.spotsLeft]),
      [
        ['35 KM', 0],
        ['5 KM', 60],
      ],
    );
    assert.ok(!('registrationsCount' in list[0]), 'internal counts are not exposed publicly');
  });

  it('the admin list shows how many registrations use each category', async () => {
    const prisma = fakePrisma([cat('a', '5 KM', 100)], { a: 7 });
    const [row] = await new AdminService(prisma).listEventCategories();
    assert.equal(row.registrationsCount, 7);
  });

  it('a category with registrations cannot be deleted (pause it instead)', async () => {
    const prisma = fakePrisma([cat('a', '5 KM', 100)], { a: 2 });
    await assert.rejects(new AdminService(prisma).deleteEventCategory('a', actor), (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.match(String(err.message), /2 registrations use this category.*Pause it instead/);
      return true;
    });
    assert.deepEqual(prisma.deleted, []);
  });

  it('an unused category can be deleted', async () => {
    const prisma = fakePrisma([cat('a', '5 KM', 100)], {});
    const res = await new AdminService(prisma).deleteEventCategory('a', actor);
    assert.equal(res.success, true);
    assert.deepEqual(prisma.deleted, ['a']);
  });
});
