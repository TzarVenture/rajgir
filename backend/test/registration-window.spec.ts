import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { AdminService, type AdminActor } from '../src/modules/admin/admin.service';
import { reserveCategoryPlaces } from '../src/modules/runners/race-capacity';
import { registrationClosedMessage, registrationState } from '../src/modules/runners/registration-window';

/**
 * Registration windows: a race category takes entries only between registration_opens_at and
 * registration_closes_at (either side may be open-ended). The API enforces it under the category
 * row lock; the public list reports it so the website can say "opens on" / "registration closed".
 */

const NOW = new Date('2027-03-01T12:00:00+05:30');
const BEFORE = new Date('2027-02-01T00:00:00+05:30');
const AFTER = new Date('2027-04-01T00:00:00+05:30');
const actor: AdminActor = { id: 'admin-1', email: 'staff@example.com', role: 'ORGANIZER' };

describe('registration window rule', () => {
  it('is open without limits, and inside the window', () => {
    assert.equal(registrationState({ registrationOpensAt: null, registrationClosesAt: null }, NOW), 'OPEN');
    assert.equal(registrationState({ registrationOpensAt: BEFORE, registrationClosesAt: AFTER }, NOW), 'OPEN');
    assert.equal(registrationState({ registrationOpensAt: BEFORE, registrationClosesAt: null }, NOW), 'OPEN');
  });

  it('is not open yet before the opening time, and closed from the closing time on', () => {
    assert.equal(registrationState({ registrationOpensAt: AFTER, registrationClosesAt: null }, NOW), 'NOT_YET_OPEN');
    assert.equal(registrationState({ registrationOpensAt: null, registrationClosesAt: BEFORE }, NOW), 'CLOSED');
    // The closing instant itself is already closed; the opening instant is already open.
    assert.equal(registrationState({ registrationOpensAt: null, registrationClosesAt: NOW }, NOW), 'CLOSED');
    assert.equal(registrationState({ registrationOpensAt: NOW, registrationClosesAt: null }, NOW), 'OPEN');
  });

  it('explains in IST when registration opens or closed', () => {
    assert.match(registrationClosedMessage('21.1 KM', { registrationOpensAt: AFTER, registrationClosesAt: null }, NOW)!, /21\.1 KM opens on 1 Apr 2027.*IST/);
    assert.match(registrationClosedMessage('5 KM', { registrationOpensAt: null, registrationClosesAt: BEFORE }, NOW)!, /5 KM closed on 1 Feb 2027.*IST/);
    assert.equal(registrationClosedMessage('5 KM', { registrationOpensAt: null, registrationClosesAt: null }, NOW), null);
  });
});

function fakeTx(row: Record<string, unknown>, used = 0) {
  return { $queryRaw: async () => [row], runnerRegistration: { count: async () => used } } as any;
}

describe('places are only reserved inside the window', () => {
  const base = { distance: '10 KM', capacity: 100, is_active: true };

  it('refuses a category that has not opened or has closed, with REGISTRATION_CLOSED', async () => {
    for (const window of [
      { registration_opens_at: AFTER, registration_closes_at: null },
      { registration_opens_at: null, registration_closes_at: BEFORE },
    ]) {
      await assert.rejects(reserveCategoryPlaces(fakeTx({ ...base, ...window }), 'cat-1', 1, NOW), (err: unknown) => {
        assert.ok(err instanceof BadRequestException);
        assert.equal((err.getResponse() as { code: string }).code, 'REGISTRATION_CLOSED');
        return true;
      });
    }
  });

  it('reserves inside the window (capacity still applies)', async () => {
    await reserveCategoryPlaces(fakeTx({ ...base, registration_opens_at: BEFORE, registration_closes_at: AFTER }, 99), 'cat-1', 1, NOW);
    await assert.rejects(reserveCategoryPlaces(fakeTx({ ...base, registration_opens_at: BEFORE, registration_closes_at: AFTER }, 100), 'cat-1', 1, NOW));
  });
});

function adminPrisma(categories: any[]) {
  const writes: any[] = [];
  return {
    writes,
    eventCategoryConfig: {
      count: async () => categories.length,
      findMany: async () => categories.map((c) => ({ ...c, _count: { registrations: 0 } })),
      upsert: async (args: any) => (writes.push(args), { id: 'new', ...args.create }),
      update: async (args: any) => (writes.push(args), { id: args.where.id, ...args.data }),
    },
    auditLog: { create: async ({ data }: any) => data },
  } as any;
}

const category = (distance: string, window: { registrationOpensAt?: Date | null; registrationClosesAt?: Date | null }) => ({
  id: distance,
  distance,
  title: distance,
  fee: 500,
  minAge: 10,
  startTime: '06:00',
  cutoffMinutes: 90,
  capacity: 100,
  isTimed: true,
  isActive: true,
  registrationOpensAt: window.registrationOpensAt ?? null,
  registrationClosesAt: window.registrationClosesAt ?? null,
  createdAt: NOW,
  updatedAt: NOW,
});

describe('race categories with registration windows (admin and public lists)', () => {
  it('the public list keeps categories outside their window and says why they take no entries', async () => {
    const prisma = adminPrisma([
      category('42.2 KM', { registrationClosesAt: BEFORE }),
      category('21.1 KM', { registrationOpensAt: AFTER }),
      category('10 KM', {}),
    ]);
    const list = await new AdminService(prisma).listPublicEventCategories(NOW);
    assert.deepEqual(
      list.map((c: any) => [c.distance, c.registrationState]),
      [
        ['42.2 KM', 'CLOSED'],
        ['21.1 KM', 'NOT_YET_OPEN'],
        ['10 KM', 'OPEN'],
      ],
    );
    assert.equal((list[1] as any).registrationOpensAt, AFTER, 'the opening time is published for the website');
  });

  const dto = (extra: Record<string, unknown>) =>
    ({ distance: '5 KM', title: 'Fun Run', fee: 500, minAge: 10, startTime: '06:00', cutoffMinutes: 90, capacity: 100, isTimed: false, isActive: true, ...extra }) as any;

  it('staff set, clear and keep the window', async () => {
    const prisma = adminPrisma([]);
    const service = new AdminService(prisma);
    await service.upsertEventCategory(dto({ registrationOpensAt: '2027-01-01T10:00:00+05:30', registrationClosesAt: '2027-10-31T23:59:00+05:30' }), actor);
    assert.deepEqual(prisma.writes[0].create.registrationOpensAt, new Date('2027-01-01T04:30:00Z'));
    assert.deepEqual(prisma.writes[0].create.registrationClosesAt, new Date('2027-10-31T18:29:00Z'));

    await service.upsertEventCategory(dto({ registrationOpensAt: null, registrationClosesAt: null }), actor);
    assert.equal(prisma.writes[1].update.registrationOpensAt, null, 'null clears the limit');

    await service.upsertEventCategory(dto({}), actor);
    assert.ok(!('registrationOpensAt' in prisma.writes[2].update), 'an absent field keeps the current value');
  });

  it('refuses a window that closes before it opens', async () => {
    const prisma = adminPrisma([]);
    await assert.rejects(
      new AdminService(prisma).upsertEventCategory(dto({ registrationOpensAt: '2027-05-01T00:00:00+05:30', registrationClosesAt: '2027-04-01T00:00:00+05:30' }), actor),
      /open before it closes/,
    );
    assert.equal(prisma.writes.length, 0);
  });
});
