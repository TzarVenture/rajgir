import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { VolunteersService } from '../src/modules/volunteers/volunteers.service';
import { AdminService } from '../src/modules/admin/admin.service';
import { ReappealVolunteerDto, RejectVolunteerDto } from '../src/modules/volunteers/dto/volunteer-ops.dto';
import { VolunteerAppealDecisionDto } from '../src/modules/admin/dto/admin.dto';
import { FakeNotifications } from './support/notificationsFake';

/** One volunteer row with the filters the service relies on (status claim, counter increment). */
function setup(initial: Record<string, unknown> = {}) {
  let row: any = { id: 'v1', userId: 'u1', status: 'rejected', reappealCount: 0, fullName: 'Asha Kumar', ...initial };
  const notifications = new FakeNotifications();
  const db: any = {
    user: { updateMany: async () => ({ count: 1 }) },
    volunteer: {
      findUnique: async () => row,
      findUniqueOrThrow: async () => row,
      update: async ({ data }: any) => (row = { ...row, ...data }),
      updateMany: async ({ where, data }: any) => {
        if (where.status && row.status !== where.status) return { count: 0 };
        const { reappealCount, ...rest } = data;
        row = { ...row, ...rest, reappealCount: row.reappealCount + (reappealCount?.increment ?? 0) };
        return { count: 1 };
      },
    },
  };
  // Rejecting also releases upcoming shifts and closes an open check-in (none here).
  db.volunteerShift = { findMany: async () => [], updateMany: async () => ({ count: 0 }) };
  db.volunteerAttendance = { updateMany: async () => ({ count: 0 }) };
  db.$transaction = (fn: any) => fn(db);
  const service = new VolunteersService(db, {} as any, notifications.asService());
  (service as any).findMine = async () => row;
  return { service, notifications, db, get row() { return row; } };
}

const errorsOf = (cls: any, body: object) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

describe('volunteer re-appeals', () => {
  it('a rejection keeps the reason and tells the volunteer', async () => {
    const t = setup({ status: 'pending' });
    await t.service.reject('v1', '  Station roles are full for your dates.  ');
    assert.equal(t.row.status, 'rejected');
    assert.ok(t.row.rejectedAt instanceof Date);
    assert.equal(t.row.rejectionNote, 'Station roles are full for your dates.');
    assert.match(t.notifications.users[0].message, /Station roles are full/);
  });

  it('a re-appeal records the reason, time and count, and points staff at the Appeals queue', async () => {
    const t = setup();
    await t.service.reappeal('u1', 'I can now attend both race days.');
    assert.equal(t.row.status, 'pending');
    assert.equal(t.row.reappealCount, 1);
    assert.equal(t.row.reappealReason, 'I can now attend both race days.');
    assert.ok(t.row.reappealedAt instanceof Date);
    assert.equal(t.notifications.admins[0].href, '/admin/appeals/volunteer');
    assert.match(t.notifications.admins[0].message, /Asha Kumar/);
  });

  it('cannot re-appeal twice in a row or without a real reason', async () => {
    const t = setup();
    await assert.rejects(t.service.reappeal('u1', 'short'), BadRequestException);
    await t.service.reappeal('u1', 'I can now attend both race days.');
    await assert.rejects(t.service.reappeal('u1', 'I can now attend both race days.'), BadRequestException, 'only rejected ones');
    assert.equal(t.row.reappealCount, 1);
  });

  it('a double click is counted once', async () => {
    const t = setup();
    // The first click claims the row between the second click's read and its write.
    const stale = { ...t.row };
    (t.service as any).findMine = async () => stale;
    await t.service.reappeal('u1', 'I can now attend both race days.');
    await assert.rejects(t.service.reappeal('u1', 'I can now attend both race days.'), ConflictException);
    assert.equal(t.row.reappealCount, 1);
  });

  it('approving clears the old rejection reason but keeps the appeal history', async () => {
    const t = setup({ status: 'pending', reappealCount: 2, rejectionNote: 'Full', reappealReason: 'Please reconsider' });
    await t.service.approve('v1');
    assert.equal(t.row.status, 'approved');
    assert.equal(t.row.rejectionNote, null);
    assert.equal(t.row.reappealCount, 2);
    assert.equal(t.row.reappealReason, 'Please reconsider');
  });

  it('validates the request bodies', () => {
    assert.deepEqual(errorsOf(ReappealVolunteerDto, {}), ['reason']);
    assert.deepEqual(errorsOf(ReappealVolunteerDto, { reason: 'x'.repeat(501) }), ['reason']);
    assert.deepEqual(errorsOf(ReappealVolunteerDto, { reason: 'Available on both days now.' }), []);
    assert.deepEqual(errorsOf(RejectVolunteerDto, { note: 'x'.repeat(301) }), ['note']);
    assert.deepEqual(errorsOf(VolunteerAppealDecisionDto, { decision: 'maybe' }), ['decision']);
    assert.deepEqual(errorsOf(VolunteerAppealDecisionDto, { decision: 'reject', note: 'Roles are full.' }), []);
  });
});

describe('admin appeals: volunteer queue and counts', () => {
  const row = (over: Record<string, unknown>) => ({
    id: 'v1',
    userId: 'u1',
    rolePreference: 'Water station',
    status: 'pending',
    reappealCount: 1,
    reappealReason: 'Free now',
    reappealedAt: new Date('2026-12-20T10:00:00Z'),
    rejectedAt: new Date('2026-12-18T10:00:00Z'),
    rejectionNote: 'Full',
    submittedAt: new Date('2026-12-20T10:00:00Z'),
    user: { firstName: 'Asha', lastName: 'Kumar', email: 'asha@example.com', phone: '9876543210' },
    ...over,
  });

  it('lists only re-appealed applications with who, why and the earlier rejection', async () => {
    let where: any;
    const admin = new AdminService({ volunteer: { findMany: async (args: any) => ((where = args.where), [row({})]) } } as any);
    const [a] = await admin.listVolunteerAppeals();
    assert.deepEqual(where, { reappealCount: { gt: 0 } });
    assert.equal(a.fullName, 'Asha Kumar');
    assert.equal(a.email, 'asha@example.com');
    assert.equal(a.reappealReason, 'Free now');
    assert.equal(a.rejectionNote, 'Full');
    assert.equal(a.reappealCount, 1);
  });

  it('only a waiting re-appeal can be decided', async () => {
    let current: any = null;
    const admin = new AdminService({ volunteer: { findUnique: async () => current } } as any);
    await assert.rejects(admin.assertOpenVolunteerAppeal('v1'), NotFoundException);
    current = { status: 'pending', reappealCount: 0 };
    await assert.rejects(admin.assertOpenVolunteerAppeal('v1'), NotFoundException, 'a first application is not an appeal');
    current = { status: 'approved', reappealCount: 1 };
    await assert.rejects(admin.assertOpenVolunteerAppeal('v1'), ConflictException);
    current = { status: 'pending', reappealCount: 1 };
    await admin.assertOpenVolunteerAppeal('v1');
  });

  it('the summary counts volunteer re-appeals and open sponsor offers', async () => {
    const zero = { count: async () => 0 };
    let volunteerWhere: any;
    let offerWhere: any;
    const admin = new AdminService({
      schoolProfile: zero,
      corporateProfile: zero,
      teamProfile: zero,
      communityOwnerQuota: zero,
      community: zero,
      runnerLateAppeal: { count: async () => 1 },
      volunteer: { count: async (a: any) => ((volunteerWhere = a.where), 2) },
      sponsorOffer: { count: async (a: any) => ((offerWhere = a.where), 3) },
      tourismPackage: zero,
    } as any);
    const s = await admin.appealsSummary();
    assert.equal(s.volunteer, 2);
    assert.equal(s.sponsorOffers, 3);
    assert.equal(s.total, 6);
    assert.deepEqual(volunteerWhere, { status: 'pending', reappealCount: { gt: 0 } });
    assert.deepEqual(offerWhere, { status: { in: ['PENDING', 'IN_DISCUSSION'] } });
  });
});
