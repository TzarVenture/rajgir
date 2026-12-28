import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { judgePosition, slotSessions, statusOf, isOpen, istInstant, istDate } from '../src/modules/communities/training.rules';

const ground = { latitude: 25.0283, longitude: 85.4214, radiusM: 150 };

describe('training attendance rules', () => {
  const session = { startsAt: istInstant('2027-01-17', '06:00'), endsAt: istInstant('2027-01-17', '07:00') };
  const at = (time: string) => istInstant('2027-01-17', time);

  it('opens 30 minutes before the start and closes at the end', () => {
    assert.equal(isOpen(session, at('05:29')), false);
    assert.equal(isOpen(session, at('05:30')), true);
    assert.equal(isOpen(session, at('07:00')), true);
    assert.equal(isOpen(session, at('07:01')), false);
  });

  it('keeps to a chosen attendance time frame', () => {
    const chosen = { ...session, opensBeforeMin: 10, closesBeforeEndMin: 40 };
    assert.deepEqual(['05:49', '05:50', '06:20', '06:21'].map((time) => isOpen(chosen, at(time))), [false, true, true, false]);
    assert.equal(statusOf(chosen, null, at('06:21')), 'ABSENT');
  });

  it('accepts a position inside the radius and refuses far or uncertain ones', () => {
    assert.equal(judgePosition(ground, { latitude: 25.0284, longitude: 85.4214, accuracy: 20 }).ok, true);
    const far = judgePosition(ground, { latitude: 25.033, longitude: 85.4214, accuracy: 20 });
    assert.ok('reason' in far && /from the ground/.test(far.reason));
    // A laptop's rough fix is fine up to 150 m, or up to a wider radius.
    const rough = (accuracy: number, radiusM = 150) => judgePosition({ ...ground, radiusM }, { latitude: 25.0283, longitude: 85.4214, accuracy }).ok;
    assert.deepEqual([rough(103), rough(150), rough(151), rough(250, 300), rough(600, 1000)], [true, true, false, true, false]);
  });

  it('counts late after 15 minutes, never for a hand mark', () => {
    const rec = (time: string, recordedById: string | null = null) => ({ markedAt: at(time), removedAt: null, recordedById });
    assert.equal(statusOf(session, rec('06:15'), at('08:00')), 'PRESENT');
    assert.equal(statusOf(session, rec('06:16'), at('08:00')), 'LATE');
    assert.equal(statusOf(session, rec('09:00', 'coach'), at('10:00')), 'PRESENT');
    assert.equal(statusOf(session, null, at('06:30')), 'NOT_YET');
    assert.equal(statusOf(session, null, at('07:01')), 'ABSENT');
    assert.equal(statusOf(session, { ...rec('06:00'), removedAt: at('08:00') }, at('09:00')), 'ABSENT');
  });

  it('builds weekly sessions in India time, none before the slot was added', () => {
    // 2027-01-17 is a Sunday.
    const slots = [{ weekday: 0, startTime: '05:00', endTime: '06:00', createdAt: istInstant('2027-01-17', '08:00') }];
    const got = slotSessions(slots, '2027-01-17', '2027-01-31');
    assert.deepEqual(got.map((s) => istDate(s.startsAt)), ['2027-01-24', '2027-01-31']);
    assert.equal(got[0].startsAt.toISOString(), '2027-01-23T23:30:00.000Z');
  });
});

const url = process.env.TEST_DATABASE_URL;

/** The service against a real database. NEVER point TEST_DATABASE_URL at a shared or production database. */
describe('training attendance (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  let prisma: any;
  let training: any;
  let communities: any;
  const stamp = Date.now();
  const ids: Record<string, string> = {};
  const now = istInstant('2027-01-17', '06:05');
  const here = { latitude: ground.latitude, longitude: ground.longitude, accuracy: 15 };

  before(async () => {
    const { PrismaClient } = require('@prisma/client');
    const { CommunitiesService } = require('../src/modules/communities/communities.service');
    const { TrainingService } = require('../src/modules/communities/training.service');
    prisma = new PrismaClient({ datasources: { db: { url } } });
    communities = new CommunitiesService(prisma, { notifyUser() {}, subscribe: async () => {}, unsubscribe: async () => {} });
    training = new TrainingService(prisma, communities);
    for (const key of ['coach', 'asha', 'ravi', 'outsider']) {
      const user = await prisma.user.create({
        data: {
          email: `training-${key}-${stamp}@example.test`,
          firstName: key,
          lastName: 'Test',
          role: key === 'coach' ? 'TEAM_CAPTAIN' : 'RUNNER',
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      ids[key] = user.id;
    }
    const community = await prisma.community.create({
      data: { ownerId: ids.coach, name: `Training ${stamp}`, description: 'Attendance test club', city: 'Patna', clubName: 'Test Club' },
      select: { id: true },
    });
    ids.community = community.id;
    await prisma.communityGround.create({ data: { communityId: community.id, name: 'Test ground', latitude: ground.latitude, longitude: ground.longitude } });
    const joinedAt = istInstant('2027-01-01', '00:00');
    for (const [key, role] of [['coach', 'OWNER'], ['asha', 'MEMBER'], ['ravi', 'MEMBER']]) {
      await prisma.communityMember.create({ data: { communityId: community.id, userId: ids[key], role, joinedAt } });
    }
  });

  after(async () => {
    if (!prisma) return;
    await prisma.community.deleteMany({ where: { id: ids.community } });
    await prisma.user.deleteMany({ where: { id: { in: [ids.coach, ids.asha, ids.ravi, ids.outsider] } } });
    await prisma.$disconnect();
  });

  it('only managers set the schedule', async () => {
    const slots = [{ weekday: 0, start: '06:00', end: '07:00' }];
    await assert.rejects(training.setSchedule(ids.asha, ids.community, slots, istInstant('2027-01-10', '05:00')), /not found/i);
    await training.setSchedule(ids.coach, ids.community, slots, istInstant('2027-01-10', '05:00'));
  });

  it('marks a member at the ground once, and refuses outsiders and far positions', async () => {
    await assert.rejects(training.checkIn(ids.outsider, ids.community, here, now), /not found/i);
    await assert.rejects(training.checkIn(ids.asha, ids.community, { ...here, latitude: 25.05 }, now), /from the ground/);
    const result = await training.checkIn(ids.asha, ids.community, here, now);
    assert.equal(result.status, 'PRESENT');
    await assert.rejects(training.checkIn(ids.asha, ids.community, here, now), /already marked/);
    await assert.rejects(training.checkIn(ids.ravi, ids.community, here, istInstant('2027-01-17', '09:00')), /No training session is open/);
  });

  it('reports present and absent, and lets a manager correct with a reason', async () => {
    const later = istInstant('2027-01-17', '12:00');
    let report = await training.report(ids.coach, ids.community, 30, later);
    const totals = (name: string) => report.members.find((m: any) => m.name.startsWith(name));
    // Sessions on the 10th and the 17th.
    assert.deepEqual([totals('asha').attended, totals('asha').total], [1, 2]);
    assert.deepEqual([totals('ravi').attended, totals('ravi').total], [0, 2]);
    assert.equal(totals('coach'), undefined);
    const today = report.sessions.find((s: any) => s.startsAt === istInstant('2027-01-17', '06:00').toISOString());
    await training.mark(ids.coach, ids.community, today.id, ids.ravi, { present: true, reason: 'No phone' }, later);
    await training.mark(ids.coach, ids.community, today.id, ids.asha, { present: false, reason: 'Left early' }, later);
    report = await training.report(ids.coach, ids.community, 30, later);
    assert.equal(totals('ravi').attended, 1);
    assert.equal(totals('asha').attended, 0);
    await assert.rejects(training.report(ids.asha, ids.community, 30, later), /not found/i);
  });

  it('a cancelled session counts for nobody, and a schedule change keeps the past', async () => {
    const later = istInstant('2027-01-17', '12:00');
    const before17 = (await training.report(ids.coach, ids.community, 30, later)).sessions.filter((s: any) => s.startsAt <= later.toISOString());
    await training.setSchedule(ids.coach, ids.community, [{ weekday: 3, start: '18:00', end: '19:00' }], later);
    let report = await training.report(ids.coach, ids.community, 30, later);
    assert.equal(report.sessions.filter((s: any) => s.startsAt <= later.toISOString()).length, before17.length);
    assert.ok(report.sessions.filter((s: any) => s.startsAt > later.toISOString()).every((s: any) => istDate(new Date(s.startsAt)) !== '2027-01-24'));
    await training.cancelSession(ids.coach, ids.community, before17[0].id, true, later);
    report = await training.report(ids.coach, ids.community, 30, later);
    assert.equal(report.members.find((m: any) => m.name.startsWith('ravi')).total, 1);
  });

  it('creates, moves and deletes a one-off session, and shows one far ahead', async () => {
    const at = istInstant('2027-01-17', '12:00');
    const added = await training.addSession(ids.coach, ids.community, { date: '2027-03-01', start: '06:00', end: '07:00' }, at);
    assert.ok((await training.report(ids.coach, ids.community, 30, at)).sessions.some((s: any) => s.id === added.id));
    const moved = await training.updateSession(ids.coach, ids.community, added.id, { date: '2027-03-02', start: '08:00', end: '09:00' }, at);
    assert.equal(moved.startsAt, istInstant('2027-03-02', '08:00').toISOString());
    await assert.rejects(training.deleteSession(ids.asha, ids.community, added.id), /not found/i);
    await training.deleteSession(ids.coach, ids.community, added.id);
    const report = await training.report(ids.coach, ids.community, 30, at);
    assert.ok(!report.sessions.some((s: any) => s.id === added.id));
  });

  it('deletes a weekly date with its records, and the schedule does not bring it back', async () => {
    const at = istInstant('2027-01-17', '12:00');
    await training.setSchedule(ids.coach, ids.community, [{ weekday: 5, start: '06:00', end: '07:00' }], at);
    const find = async () => (await training.report(ids.coach, ids.community, 30, at)).sessions.find((s: any) => s.startsAt === istInstant('2027-01-22', '06:00').toISOString());
    const friday = await find();
    await training.deleteSession(ids.coach, ids.community, friday.id);
    assert.equal(await find(), undefined);
    await assert.rejects(training.cancelSession(ids.coach, ids.community, friday.id, true), /not found/i);
    // A one-off can take the same time again.
    const again = await training.addSession(ids.coach, ids.community, { date: '2027-01-22', start: '06:00', end: '08:00' }, at);
    assert.equal(again.extra, true);
    await training.deleteSession(ids.coach, ids.community, again.id);
    // Cancelled dates of a removed weekly day do not linger.
    const next = (await training.report(ids.coach, ids.community, 30, at)).sessions.find((s: any) => s.startsAt === istInstant('2027-01-29', '06:00').toISOString());
    await training.cancelSession(ids.coach, ids.community, next.id, true, at);
    await training.setSchedule(ids.coach, ids.community, [], at);
    assert.equal(await prisma.trainingSession.count({ where: { id: next.id } }), 0);
  });

  it('stores a chosen time frame, keeps cancelled dates when only it changes, and refuses an empty one', async () => {
    const at = istInstant('2027-01-17', '12:00');
    const slot = { weekday: 2, start: '06:00', end: '07:00' };
    await training.setSchedule(ids.coach, ids.community, [slot], at);
    const find = async () => (await training.report(ids.coach, ids.community, 30, at)).sessions.find((s: any) => s.startsAt === istInstant('2027-01-19', '06:00').toISOString());
    await training.cancelSession(ids.coach, ids.community, (await find()).id, true, at);
    await training.setSchedule(ids.coach, ids.community, [{ ...slot, opensBeforeMin: 10, closesBeforeEndMin: 40 }], at);
    const changed = await find();
    assert.equal(changed.cancelled, true);
    assert.equal(changed.opensAt, istInstant('2027-01-19', '05:50').toISOString());
    assert.equal(changed.closesAt, istInstant('2027-01-19', '06:20').toISOString());
    const empty = { date: '2027-03-05', start: '06:00', end: '07:00', opensBeforeMin: 0, closesBeforeEndMin: 60 };
    await assert.rejects(training.addSession(ids.coach, ids.community, empty, at), /close after it opens/);
    await training.setSchedule(ids.coach, ids.community, [], at);
  });

  it('saves the ground point and keeps it when an edit leaves it out', async () => {
    await communities.update(ids.coach, ids.community, { ground: { name: 'Renamed ground' } });
    const row = await prisma.communityGround.findUnique({ where: { communityId: ids.community } });
    assert.equal(row.latitude, ground.latitude);
    await assert.rejects(communities.update(ids.coach, ids.community, { ground: { name: 'Ground', latitude: 25 } }), /both/);
  });
});
