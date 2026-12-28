import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { VolunteerAttendanceService } from '../src/modules/volunteers/volunteer-attendance.service';
import { VolunteerOpsService } from '../src/modules/volunteers/volunteer-ops.service';
import { badgeCode } from '../src/modules/volunteers/volunteers.rules';

/**
 * Volunteer attendance against a real PostgreSQL database with all migrations applied: the forgotten check-out
 * reminder and automatic check-out, correction requests (missed check-in, forgotten check-out), the staff register
 * and its filters, a volunteer's month calendar, deleting a station without losing history, the signed badge check,
 * and station tasks done by each volunteer for themselves.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database. NEVER a shared or production one.
 */
const url = process.env.TEST_DATABASE_URL;
const H = 3_600_000;

async function failure(promise: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    const body = err.getResponse() as string | { message: string | string[] };
    return { status: err.getStatus(), message: typeof body === 'string' ? body : String(body.message) };
  }
  assert.fail('expected the call to fail');
}

describe('volunteer attendance (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let ops: VolunteerOpsService;
  let attendance: VolunteerAttendanceService;
  const tag = Math.random().toString(36).slice(2, 8);
  const staff = { id: '00000000-0000-4000-8000-0000000000ac', email: `vol-att-staff-${tag}@example.com`, role: 'SUPER_ADMIN' };
  const userIds: string[] = [];
  const stationIds: string[] = [];
  const previousSecret = process.env.VOLUNTEER_BADGE_SECRET;
  // A fixed "now": the afternoon of 21 Nov 2027 (India time).
  const now = new Date('2027-11-21T09:00:00Z');
  const today = '2027-11-21';

  async function volunteer(name: string) {
    const user = await prisma.user.create({
      data: { firstName: name, lastName: 'Helper', email: `${name.toLowerCase()}-${tag}@example.com`, phone: String(Math.floor(6e9 + Math.random() * 3e9)), role: 'VOLUNTEER', status: 'ACTIVE' },
    });
    userIds.push(user.id);
    const v = await prisma.volunteer.create({
      data: { userId: user.id, tShirtSize: 'M', emergencyContactName: 'Contact', emergencyContactPhone: '9000000000', rolePreference: 'Water Stations', status: 'approved' },
    });
    return { user, v };
  }

  async function station(name: string) {
    const s = await prisma.volunteerStation.create({ data: { name: `${name} ${tag}`, role: 'Water Stations', capacity: 10 } });
    stationIds.push(s.id);
    return s;
  }

  const shift = (volunteerId: string, stationId: string, startsAt: Date, endsAt: Date) =>
    prisma.volunteerShift.create({ data: { volunteerId, stationId, role: 'Water Stations', startsAt, endsAt, status: 'CONFIRMED' } });

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    ops = new VolunteerOpsService(prisma as never);
    attendance = new VolunteerAttendanceService(prisma as never, ops);
    process.env.VOLUNTEER_BADGE_SECRET = 'test-badge-secret-0123456789abcdef';
  });

  after(async () => {
    if (previousSecret === undefined) delete process.env.VOLUNTEER_BADGE_SECRET;
    else process.env.VOLUNTEER_BADGE_SECRET = previousSecret;
    if (!prisma) return;
    await prisma.volunteerTask.deleteMany({ where: { createdBy: staff.email } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // volunteers, shifts, check-ins and requests cascade
    await prisma.volunteerStation.deleteMany({ where: { id: { in: stationIds } } });
    await prisma.auditLog.deleteMany({ where: { actorEmail: staff.email } });
    await prisma.$disconnect();
  });

  it('reminds a volunteer who forgot to check out, then closes the check-in at the shift end two hours later', async () => {
    const { v } = await volunteer('Asha');
    const st = await station('Water Point KM 5');
    const s = await shift(v.id, st.id, new Date(now.getTime() - 6 * H), new Date(now.getTime() - H));
    const a = await prisma.volunteerAttendance.create({ data: { volunteerId: v.id, shiftId: s.id, station: st.name, checkInAt: new Date(now.getTime() - 6 * H + 5 * 60_000) } });
    await prisma.volunteer.update({ where: { id: v.id }, data: { dutyStatus: 'ON_DUTY' } });

    const first = await attendance.runCheckoutSweep(now);
    assert.ok(first.reminded >= 1);
    assert.ok((await prisma.volunteerAttendance.findUniqueOrThrow({ where: { id: a.id } })).checkoutReminderAt, 'reminded once');
    const remindedAt = (await prisma.volunteerAttendance.findUniqueOrThrow({ where: { id: a.id } })).checkoutReminderAt!;
    await attendance.runCheckoutSweep(new Date(now.getTime() + 30 * 60_000));
    const later = await prisma.volunteerAttendance.findUniqueOrThrow({ where: { id: a.id } });
    assert.equal(later.checkOutAt, null, 'not closed before two hours');
    assert.equal(later.checkoutReminderAt!.getTime(), remindedAt.getTime(), 'no second reminder');

    await attendance.runCheckoutSweep(new Date(now.getTime() + 2 * H));
    const closed = await prisma.volunteerAttendance.findUniqueOrThrow({ where: { id: a.id } });
    assert.equal(closed.checkOutAt?.getTime(), s.endsAt.getTime(), 'closed at the shift end, so the hours count');
    assert.equal(closed.autoCheckedOut, true);
    assert.equal((await prisma.volunteer.findUniqueOrThrow({ where: { id: v.id } })).dutyStatus, 'OFF_DUTY');

    // The register shows it under "no check-out", with the full shift's hours.
    const reg = await attendance.register({ from: today, to: today, q: `asha-${tag}`, status: 'no_checkout' }, now);
    assert.equal(reg.total, 1);
    assert.equal(reg.rows[0].autoCheckedOut, true);
    assert.ok(reg.rows[0].hours > 4.8 && reg.rows[0].hours < 5, `hours ${reg.rows[0].hours}`);

    // The volunteer says they left earlier; staff approve with the requested times.
    const req = await attendance.createRequest(v.userId, { attendanceId: a.id, checkInAt: closed.checkInAt.toISOString(), checkOutAt: new Date(now.getTime() - 2 * H).toISOString(), reason: 'I left an hour early, my supervisor knows.' }, now);
    assert.equal(req.kind, 'MISSED_CHECK_OUT');
    assert.equal((await failure(attendance.createRequest(v.userId, { attendanceId: a.id, checkInAt: closed.checkInAt.toISOString(), checkOutAt: now.toISOString(), reason: 'Sending it again' }, now))).status, 409);
    await attendance.approveRequest(req.id, {}, staff, now);
    const fixed = await prisma.volunteerAttendance.findUniqueOrThrow({ where: { id: a.id } });
    assert.equal(fixed.checkOutAt?.getTime(), now.getTime() - 2 * H);
    assert.equal(fixed.autoCheckedOut, false);
    assert.equal((await failure(attendance.approveRequest(req.id, {}, staff, now))).status, 409, 'answered once');
  });

  it('a volunteer who was there but never checked in asks for it; staff approve and the shift counts', async () => {
    const { v } = await volunteer('Bina');
    const st = await station('Marshal Point 3');
    const s = await shift(v.id, st.id, new Date(now.getTime() - 5 * H), new Date(now.getTime() - 2 * H));
    let reg = await attendance.register({ from: today, q: `bina-${tag}`, status: 'absent' }, now);
    assert.equal(reg.total, 1, 'absent before the request');
    assert.equal(reg.rows[0].state, 'MISSED');

    const future = await shift(v.id, st.id, new Date(now.getTime() + 2 * H), new Date(now.getTime() + 4 * H));
    assert.equal((await failure(attendance.createRequest(v.userId, { shiftId: future.id, checkInAt: now.toISOString(), checkOutAt: now.toISOString(), reason: 'Too early' }, now))).status, 400);

    const req = await attendance.createRequest(v.userId, { shiftId: s.id, checkInAt: s.startsAt.toISOString(), checkOutAt: s.endsAt.toISOString(), reason: 'No signal at the marshal point.' }, now);
    assert.equal(req.kind, 'MISSED_CHECK_IN');
    assert.ok((await attendance.listRequests('PENDING')).some((r) => r.id === req.id));
    assert.equal((await failure(attendance.rejectRequest(req.id, {}, staff, now))).status, 400, 'a rejection needs a reason');
    await attendance.approveRequest(req.id, { note: 'Supervisor confirmed' }, staff, now);

    reg = await attendance.register({ from: today, q: `bina-${tag}` }, now);
    const row = reg.rows.find((r) => r.shiftId === s.id)!;
    assert.equal(row.state, 'COMPLETED');
    assert.equal(row.method, 'MANUAL');
    assert.equal(row.hours, 3);

    const people = await attendance.register({ from: today, q: `bina-${tag}`, view: 'volunteers' }, now);
    assert.equal(people.total, 1);
    assert.equal(people.volunteers[0].hours, 3);
    assert.equal(people.volunteers[0].shifts, 2);

    const month = await attendance.calendar(v.id, '2027-11', now);
    assert.equal(month.rows.length, 2);
    assert.equal(month.requests[0].status, 'APPROVED');
    const exported = await attendance.exportRows({ from: today, q: `bina-${tag}` }, now);
    assert.equal(exported.rows.length, 2);
  });

  it('deleting a station keeps past shifts and hours under its name; upcoming shifts are cancelled', async () => {
    const { v } = await volunteer('Chandu');
    const st = await station('Baggage Tent');
    const past = await shift(v.id, st.id, new Date(now.getTime() - 4 * H), new Date(now.getTime() - 3 * H));
    await prisma.volunteerAttendance.create({ data: { volunteerId: v.id, shiftId: past.id, station: st.name, checkInAt: past.startsAt, checkOutAt: past.endsAt } });
    const upcoming = await shift(v.id, st.id, new Date(now.getTime() + 3 * H), new Date(now.getTime() + 5 * H));

    const res = await ops.deleteStation(st.id, staff, now);
    assert.equal(res.cancelledShifts, 1);
    assert.equal((await prisma.volunteerShift.findUniqueOrThrow({ where: { id: upcoming.id } })).status, 'CANCELLED');
    const reg = await attendance.register({ from: today, q: `chandu-${tag}` }, now);
    assert.equal(reg.total, 1, 'the cancelled shift is not expected any more');
    assert.equal(reg.rows[0].station, st.name);
    assert.equal(reg.rows[0].stationDeleted, true);
    assert.equal(reg.rows[0].hours, 1);
    // The name is free again.
    const again = await ops.createStation({ name: st.name, role: 'Baggage Drop', capacity: 5 } as never, staff);
    stationIds.push(again.id);
  });

  it('a badge QR verifies only when it is genuine', async () => {
    const { v } = await volunteer('Deepa');
    const ok = await attendance.verifyBadge(badgeCode(v.id)!, now);
    assert.equal(ok.valid, true);
    assert.equal(ok.valid && ok.volunteer.id, v.id);
    const fake = await attendance.verifyBadge(`RMV1.${v.id}.AAAAAAAAAAAAAAAAAAAAAA`, now);
    assert.equal(fake.valid, false);
    assert.equal((await attendance.verifyBadge(`RAJGIR-VOLUNTEER:${v.id}`, now)).valid, false);
  });

  it('a station task is done by each volunteer for themselves; staff can tick it for one person or close it for all', async () => {
    const a = await volunteer('Esha');
    const b = await volunteer('Farid');
    const st = await station('Water Point KM 10');
    await shift(a.v.id, st.id, new Date(now.getTime() + H), new Date(now.getTime() + 3 * H));
    await shift(b.v.id, st.id, new Date(now.getTime() + H), new Date(now.getTime() + 3 * H));
    const task = await ops.createTask({ title: 'Fill the water drums', stationId: st.id } as never, staff);

    await ops.setTaskDoneByVolunteer(a.user.id, task.id, true);
    assert.equal((await ops.myTasks(a.user.id)).find((t) => t.id === task.id)!.status, 'DONE');
    assert.equal((await ops.myTasks(b.user.id)).find((t) => t.id === task.id)!.status, 'PENDING', "Esha's tick is not Farid's");
    let row = (await ops.listTasks({ stationId: st.id }))[0];
    assert.equal(row.assigneeCount, 2);
    assert.equal(row.doneCount, 1);

    await ops.setTaskDoneByStaff(task.id, true, undefined, staff, b.v.id);
    row = (await ops.listTasks({ stationId: st.id }))[0];
    assert.equal(row.doneCount, 2);
    assert.equal(row.assignees.find((p) => p.volunteerId === b.v.id)!.completedByRole, 'ADMIN');

    await ops.setTaskDoneByVolunteer(a.user.id, task.id, false);
    assert.equal((await ops.myTasks(a.user.id)).find((t) => t.id === task.id)!.status, 'PENDING');
    await ops.setTaskDoneByStaff(task.id, true, undefined, staff);
    assert.equal((await ops.myTasks(a.user.id)).find((t) => t.id === task.id)!.status, 'DONE', 'closed by staff for everyone');
    assert.equal((await failure(ops.setTaskDoneByVolunteer(a.user.id, task.id, false))).status, 400);
  });
});
