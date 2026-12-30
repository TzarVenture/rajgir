import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ChatReportAction, ChatReportStatus } from '@prisma/client';
import { ChatReportsService } from '../src/modules/chat/chat-reports.service';
import { RunnersService } from '../src/modules/runners/runners.service';
import { GroupOpsService } from '../src/modules/registrations/group-ops.service';
import { VolunteersService } from '../src/modules/volunteers/volunteers.service';
import { AdminService } from '../src/modules/admin/admin.service';
import { FakeNotifications } from './support/notificationsFake';

/** A users table whose updateMany honours the `status: { not }` filter, like the real one. */
class Users {
  rows = new Map<string, { id: string; status: string }>();
  add(id: string, status: string) {
    this.rows.set(id, { id, status });
  }
  status(id: string) {
    return this.rows.get(id)?.status;
  }
  delegate = {
    update: async ({ where, data }: any) => Object.assign(this.rows.get(where.id)!, data),
    updateMany: async ({ where, data }: any) => {
      const row = this.rows.get(where.id);
      if (!row || (where.status?.not && row.status === where.status.not)) return { count: 0 };
      Object.assign(row, data);
      return { count: 1 };
    },
  };
}

const actor = { id: 'staff-1', email: 'staff@example.com', role: 'SUPER_ADMIN' as any };

describe('chat moderation notifications', () => {
  const setup = () => {
    const notifications = new FakeNotifications();
    const db: any = {
      chatReport: {
        findUnique: async () => ({
          id: 'r1',
          reporterId: 'reporter',
          reportedUserId: 'reported',
          reportedUser: { id: 'reported', role: 'RUNNER', status: 'ACTIVE', email: 'x@example.com', firstName: 'Zed', lastName: 'Test' },
        }),
        update: async ({ data }: any) => ({ id: 'r1', ...data }),
      },
      user: { update: async () => ({}) },
      auditLog: { create: async () => ({}) },
    };
    db.$transaction = (fn: any) => fn(db);
    const gateway: any = { kick: () => undefined };
    return { notifications, reports: new ChatReportsService(db, gateway, notifications.asService()) };
  };
  const toReported = (n: FakeNotifications) => n.users.filter((u) => u.userId === 'reported');

  it('internal notes never reach the reported person; review and dismissal stay silent', async () => {
    for (const status of [ChatReportStatus.UNDER_REVIEW, ChatReportStatus.DISMISSED]) {
      const { notifications, reports } = setup();
      await reports.resolve(actor, 'r1', { status, adminNotes: 'reporter says he threatened her' } as any);
      assert.deepEqual(toReported(notifications), [], status);
      assert.equal(notifications.users.length, 1); // the reporter still hears back
    }
    const { notifications, reports } = setup();
    await reports.resolve(actor, 'r1', { status: ChatReportStatus.RESOLVED, actionTaken: ChatReportAction.USER_SUSPENDED, adminNotes: 'internal: repeat offender' });
    const [msg] = toReported(notifications);
    assert.equal(msg.title, 'Account suspended by moderation');
    assert.doesNotMatch(msg.message, /internal|offender/);
  });

  it('a warning delivers the moderator text, which is the warning itself', async () => {
    const { notifications, reports } = setup();
    await reports.resolve(actor, 'r1', { status: ChatReportStatus.RESOLVED, actionTaken: ChatReportAction.WARNING, adminNotes: 'Please keep messages respectful.' });
    assert.equal(toReported(notifications)[0].message, 'Please keep messages respectful.');
  });
});

describe('runner self-service on multi-race accounts', () => {
  const make = (db: any) => {
    const users: any = { updateIdentity: async () => undefined };
    const service = new RunnersService(db, users, new FakeNotifications().asService(), {} as any);
    (service as any).getMine = async () => 'view';
    return service;
  };

  it('revoke must name the entry when the runner has more than one', async () => {
    const service = make({ runnerRegistration: { count: async () => 2 } });
    await assert.rejects(service.revokeRace('u1'), BadRequestException);
  });

  it('after the bib print cutoff, bib name is locked while T-shirt and personal details still update', async () => {
    const writes: any[] = [];
    const existing = { id: 'g1', bibNumber: '20001', bibName: 'ASHA', tshirtSize: 'M', kitCollectedAt: null };
    const db: any = {
      platformSetting: { findUnique: async () => ({ value: '2020-01-01' }) },
      runnerRegistration: { findFirst: async () => existing, updateMany: async (args: any) => (writes.push(args), { count: 1 }) },
    };
    db.$transaction = (fn: any) => fn(db);
    const service = make(db);
    const dto: any = { firstName: 'Asha', lastName: 'V', phone: '9876543210', bibName: 'ASHA', tshirtSize: 'L', city: 'Patna', state: 'Bihar', pincode: '800001' };

    await assert.rejects(service.updateProfile('u1', { ...dto, bibName: 'QUEEN' }), BadRequestException);
    assert.equal(writes.length, 0);

    await service.updateProfile('u1', dto);
    assert.equal(writes.find((w) => 'bibName' in w.data), undefined);
    assert.deepEqual(writes.find((w) => 'tshirtSize' in w.data).where, { userId: 'u1', kitCollectedAt: null });
    assert.equal(writes.find((w) => 'city' in w.data).where.userId, 'u1');
  });

  it('a collected kit keeps its T-shirt size', async () => {
    const db: any = {
      platformSetting: { findUnique: async () => null },
      runnerRegistration: { findFirst: async () => ({ bibNumber: null, bibName: 'ASHA', tshirtSize: 'M', kitCollectedAt: new Date() }) },
    };
    const dto: any = { firstName: 'Asha', lastName: 'V', phone: '9876543210', bibName: 'ASHA', tshirtSize: 'XL', city: 'Patna', state: 'Bihar', pincode: '800001' };
    await assert.rejects(make(db).updateProfile('u1', dto), BadRequestException);
  });
});

describe('group roster deletion', () => {
  const make = (regs: any[]) => {
    const deleted: string[] = [];
    const db: any = {
      user: {
        findUnique: async ({ where }: any) =>
          where.id === 'captain'
            ? { id: 'captain', role: 'TEAM_CAPTAIN', teamProfile: { teamName: 'Club', city: 'Patna', maxRunnerQuota: 50 } }
            : { id: 'runner', registeredByUserId: 'captain', supabaseAuthId: null, runnerRegistrations: regs },
        delete: async () => deleted.push('user'),
      },
      raceResult: { deleteMany: async () => ({}) },
      runnerRegistration: { delete: async () => deleted.push('registration') },
    };
    db.$transaction = (fn: any) => fn(db);
    return { deleted, ops: new GroupOpsService(db, {} as any) };
  };
  const reg = (over: any = {}) => ({ id: 'g1', bibNumber: null, kitCollectedAt: null, paymentStatus: 'PENDING', _count: { paymentOrders: 0 }, ...over });

  it('refuses when the runner has their own entries or a payment on record', async () => {
    for (const regs of [[reg(), reg({ id: 'g2' })], [reg({ paymentStatus: 'CONFIRMED' })], [reg({ _count: { paymentOrders: 1 } })]]) {
      const { deleted, ops } = make(regs);
      await assert.rejects(ops.deleteManagedRunner('captain', 'runner'), ForbiddenException);
      assert.deepEqual(deleted, []);
    }
  });

  it('still removes an untouched, unpaid roster entry', async () => {
    const { deleted, ops } = make([reg()]);
    await ops.deleteManagedRunner('captain', 'runner');
    assert.deepEqual(deleted, ['registration', 'user']);
  });
});

describe('approval decisions never lift an admin suspension', () => {
  it('volunteer approve, reject and re-appeal leave a suspended account suspended', async () => {
    const users = new Users();
    users.add('vu', 'SUSPENDED');
    let volunteer: any = { id: 'v1', userId: 'vu', status: 'pending' };
    const db: any = {
      user: users.delegate,
      volunteer: {
        findUnique: async () => volunteer,
        findFirst: async () => volunteer,
        findUniqueOrThrow: async () => volunteer,
        update: async ({ data }: any) => (volunteer = { ...volunteer, ...data }),
        updateMany: async ({ where, data }: any) => {
          if (where.status && volunteer.status !== where.status) return { count: 0 };
          const { reappealCount, ...rest } = data;
          volunteer = { ...volunteer, ...rest, reappealCount: (volunteer.reappealCount ?? 0) + (reappealCount?.increment ?? 0) };
          return { count: 1 };
        },
      },
    };
    // Rejecting also releases upcoming shifts and closes an open check-in (none here).
    db.volunteerShift = { findMany: async () => [], updateMany: async () => ({ count: 0 }) };
    db.volunteerAttendance = { updateMany: async () => ({ count: 0 }) };
    db.$transaction = (fn: any) => fn(db);
    const service = new VolunteersService(db, {} as any, new FakeNotifications().asService());
    (service as any).findMine = async () => volunteer;

    await service.approve('v1');
    assert.equal(users.status('vu'), 'SUSPENDED');
    await service.reject('v1');
    assert.equal(users.status('vu'), 'SUSPENDED');
    await service.reappeal('vu', 'I can now attend both race days.');
    assert.equal(users.status('vu'), 'SUSPENDED');

    users.add('vu', 'PENDING_APPROVAL');
    await service.approve('v1');
    assert.equal(users.status('vu'), 'ACTIVE');
  });

  it('approving an application lifts only a suspension that came from its own rejection', async () => {
    const users = new Users();
    let profile = { id: 'p1', userId: 'pu', status: 'pending', expoStalls: [] as Array<{ id: string }> };
    const db: any = {
      user: users.delegate,
      vendorProfile: {
        findUnique: async () => profile,
        update: async ({ data }: any) => (profile = { ...profile, ...data }),
      },
      auditLog: { create: async () => ({}) },
    };
    db.$transaction = (fn: any) => fn(db);
    const admin = new AdminService(db);

    users.add('pu', 'SUSPENDED'); // suspended by an admin while the application was pending
    await admin.reviewApplication('vendor', 'p1', 'approve', actor);
    assert.equal(users.status('pu'), 'SUSPENDED');

    profile = { ...profile, status: 'rejected' }; // rejected earlier, which suspended the login
    await admin.reviewApplication('vendor', 'p1', 'approve', actor);
    assert.equal(users.status('pu'), 'ACTIVE');
  });
});
