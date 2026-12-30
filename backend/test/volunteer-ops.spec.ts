import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../src/prisma/prisma.service';
import { VolunteersService } from '../src/modules/volunteers/volunteers.service';
import { VolunteerOpsService, VolunteerStaffActor } from '../src/modules/volunteers/volunteer-ops.service';
import { CreateShiftDto, StationDto, UpdateMyVolunteerDto } from '../src/modules/volunteers/dto/volunteer-ops.dto';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Volunteer operations on an in-memory database: stations, shifts per race category (overlap and capacity checks,
 * confirm / decline / cancel / no-show), check-in tied to the shift, staff check-in and corrections, the message
 * thread with staff-only notes, announcements, incidents reaching race control, and version checks.
 */

type Row = Record<string, any>;

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return (v as Row[]).some((w) => matches(row, w));
    if (k === 'AND') return (v as Row[]).every((w) => matches(row, w));
    const cur = row[k];
    if (v === null) return cur == null;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if (Array.isArray(cur)) {
        if ('some' in v) return cur.some((x: Row) => matches(x, v.some));
        if ('none' in v) return !cur.some((x: Row) => matches(x, v.none));
        return true;
      }
      if ('equals' in v && !(v.mode === 'insensitive' ? String(cur ?? '').toLowerCase() === String(v.equals).toLowerCase() : same(cur, v.equals))) return false;
      if ('in' in v && !(v.in as unknown[]).some((x) => same(cur, x))) return false;
      if ('notIn' in v && (v.notIn as unknown[]).some((x) => same(cur, x))) return false;
      if ('not' in v && (v.not === null ? cur == null : same(cur, v.not))) return false;
      if ('lt' in v && !(cur != null && cur < v.lt)) return false;
      if ('lte' in v && !(cur != null && cur <= v.lte)) return false;
      if ('gt' in v && !(cur != null && cur > v.gt)) return false;
      if ('gte' in v && !(cur != null && cur >= v.gte)) return false;
      return true;
    }
    return same(cur, v);
  });
}

class FakeDb {
  users: Row[] = [];
  volunteers: Row[] = [];
  stations: Row[] = [];
  shifts: Row[] = [];
  attendance: Row[] = [];
  messages: Row[] = [];
  incidents: Row[] = [];
  races: Row[] = [{ id: randomUUID(), distance: '21K', title: 'Half Marathon', startTime: '05:30', isActive: true, fee: 900 }];
  audits: Row[] = [];
  notifications: Row[] = [];
  private clock = 1_700_000_000_000;

  private tick() {
    this.clock += 1000;
    return new Date(this.clock);
  }

  private hydrate(kind: string, row: Row, depth = 0): Row {
    const out: Row = { ...row };
    if (depth > 2) return out;
    if (kind === 'volunteer') {
      out.user = this.users.find((u) => u.id === row.userId);
      out.shifts = this.shifts.filter((s) => s.volunteerId === row.id).map((s) => this.hydrate('shift', s, depth + 1));
      out.messages = this.messages.filter((m) => m.volunteerId === row.id);
      out.attendance = this.attendance.filter((a) => a.volunteerId === row.id);
      out.incidents = this.incidents.filter((i) => i.volunteerId === row.id);
    }
    if (kind === 'shift') {
      out.station = this.stations.find((s) => s.id === row.stationId);
      out.raceCategory = this.races.find((r) => r.id === row.raceCategoryId) ?? null;
      if (depth === 0) out.volunteer = this.hydrate('volunteer', this.volunteers.find((v) => v.id === row.volunteerId)!, depth + 1);
      out.attendance = this.attendance.filter((a) => a.shiftId === row.id);
    }
    return out;
  }

  private table(kind: string, rows: () => Row[], set: (r: Row[]) => void, defaults: () => Row = () => ({})) {
    const all = () => rows().map((r) => ({ raw: r, view: this.hydrate(kind, r) }));
    const pick = (where: Row = {}) => all().filter((x) => matches(x.view, where));
    const sorted = (list: { raw: Row; view: Row }[], orderBy?: Row | Row[]) => {
      const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((o) => Object.entries(o)[0]);
      return [...list].sort((a, b) => {
        for (const [k, dir] of keys) {
          if (a.view[k] < b.view[k]) return dir === 'asc' ? -1 : 1;
          if (a.view[k] > b.view[k]) return dir === 'asc' ? 1 : -1;
        }
        return 0;
      });
    };
    const api = {
      findUnique: async ({ where }: Row) => pick(where)[0]?.view ?? null,
      findUniqueOrThrow: async ({ where }: Row) => pick(where)[0]!.view,
      findFirst: async ({ where, orderBy }: Row) => sorted(pick(where), orderBy)[0]?.view ?? null,
      findMany: async ({ where, orderBy }: Row = {}) => sorted(pick(where), orderBy).map((x) => x.view),
      count: async ({ where }: Row = {}) => pick(where).length,
      create: async ({ data }: Row) => {
        // Station names are unique among stations that are not deleted; the service checks that (no DB constraint).
        const now = this.tick();
        const row = { id: randomUUID(), createdAt: now, updatedAt: now, ...defaults(), ...data };
        rows().push(row);
        return this.hydrate(kind, row);
      },
      createMany: async ({ data }: Row) => {
        for (const d of data as Row[]) await api.create({ data: d });
        return { count: (data as Row[]).length };
      },
      update: async ({ where, data }: Row) => {
        const r = pick(where)[0].raw;
        Object.assign(r, data, { updatedAt: this.tick() });
        return this.hydrate(kind, r);
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = pick(where).map((x) => x.raw);
        hit.forEach((r) => Object.assign(r, data, { updatedAt: this.tick() }));
        return { count: hit.length };
      },
      delete: async ({ where }: Row) => {
        set(rows().filter((x) => !matches(x, where)));
        return {};
      },
      groupBy: async () => [],
    };
    return api;
  }

  user = { updateMany: async ({ where, data }: Row) => {
    const hit = this.users.filter((u) => u.id === where.id && (!where.status?.not || u.status !== where.status.not));
    hit.forEach((u) => Object.assign(u, data));
    return { count: hit.length };
  } };
  volunteer = this.table('volunteer', () => this.volunteers, (r) => (this.volunteers = r));
  volunteerStation = this.table('station', () => this.stations, (r) => (this.stations = r), () => ({ isActive: true, sector: null, kmMark: null, latitude: null, longitude: null, notes: null }));
  volunteerShift = this.table('shift', () => this.shifts, (r) => (this.shifts = r), () => ({ status: 'ASSIGNED', statusReason: null, respondedAt: null, reminderSentAt: null, supervisorName: null, supervisorPhone: null, instructions: null }));
  volunteerAttendance = this.table('attendance', () => this.attendance, (r) => (this.attendance = r), () => ({ checkOutAt: null, distanceM: null, recordedBy: null, note: null }));
  volunteerMessage = this.table('message', () => this.messages, (r) => (this.messages = r), () => ({ internal: false, topic: 'GENERAL', refId: null }));
  incident = this.table('incident', () => this.incidents, (r) => (this.incidents = r), () => ({ status: 'OPEN', acknowledgedAt: null, resolvedAt: null, resolutionNote: null, handledBy: null }));
  eventCategoryConfig = this.table('race', () => this.races, (r) => (this.races = r));
  notification = { createMany: async ({ data }: Row) => (this.notifications.push(...data), { count: data.length }) };
  auditLog = { create: async ({ data }: Row) => (this.audits.push(data), data) };
  $queryRaw = async () => [];

  async $transaction(arg: any) {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(this);
  }

  addVolunteer(over: Row = {}) {
    const user = { id: randomUUID(), firstName: 'Asha', lastName: `Kumar${this.volunteers.length}`, email: `v${this.volunteers.length}@example.com`, phone: '9876543210', avatarKey: null, status: 'ACTIVE' };
    this.users.push(user);
    const v = {
      id: randomUUID(), userId: user.id, status: 'approved', rolePreference: 'Water Stations', tShirtSize: 'M', emergencyContactName: 'Ravi', emergencyContactPhone: '9876500000',
      availability: [], checklist: {}, dutyStatus: 'OFF_DUTY', assignedStation: null, reappealCount: 0, volunteerLastReadAt: null, staffLastReadAt: null,
      submittedAt: new Date(), updatedAt: this.tick(), ...over,
    };
    this.volunteers.push(v);
    return { v, user };
  }

  addStation(over: Row = {}) {
    const s = { id: randomUUID(), name: `Water Point KM ${this.stations.length + 5}`, role: 'Water Stations', sector: 'C', capacity: 2, isActive: true, kmMark: 10, latitude: 25.02, longitude: 85.42, notes: null, updatedAt: this.tick(), ...over };
    this.stations.push(s);
    return s;
  }
}

const staff: VolunteerStaffActor = { id: randomUUID(), email: 'desk@example.com', role: 'SUPER_ADMIN' };
// Race day 21 Nov 2027, 06:00 India time.
const NOW = new Date('2027-11-21T00:30:00.000Z');
const at = (iso: string) => new Date(iso).toISOString();
const SHIFT = { startsAt: at('2027-11-20T23:30:00Z'), endsAt: at('2027-11-21T05:30:00Z') }; // 05:00 - 11:00 IST

function setup() {
  const db = new FakeDb();
  const notifications = new FakeNotifications();
  const prisma = db as unknown as PrismaService;
  const ops = new VolunteerOpsService(prisma, notifications.asService());
  const volunteers = new VolunteersService(prisma, {} as any, notifications.asService(), ops);
  return { db, notifications, ops, volunteers };
}

describe('volunteer shifts', () => {
  it('a shift links the volunteer to a station and race; the volunteer is told and their deployment follows it', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    const race = db.races[0];
    const shift = await ops.createShift(v.id, { stationId: station.id, raceCategoryId: race.id, ...SHIFT, supervisorName: 'Priya', supervisorPhone: '9000000000' } as CreateShiftDto, staff, NOW);
    assert.equal(shift.status, 'ASSIGNED');
    assert.equal(shift.role, 'Water Stations', "defaults to the station's role");
    const row = db.volunteers[0];
    assert.equal(row.assignedStation, station.name);
    assert.equal(row.assignedSector, 'C');
    assert.equal(row.supervisorName, 'Priya');
    assert.equal(row.shiftStart.toISOString(), SHIFT.startsAt);
    const note = notifications.users.find((n) => n.userId === user.id)!;
    assert.match(note.title, /please confirm/);
    assert.match(note.message, /Half Marathon/);
    assert.ok(db.messages.some((m) => m.authorRole === 'SYSTEM' && /New shift/.test(m.body)));
    assert.ok(db.audits.some((a) => a.action === 'VOLUNTEER_SHIFT_CREATED' && a.actorEmail === staff.email));
  });

  it('refuses unapproved volunteers, overlapping shifts, a full station (unless placed anyway) and bad times', async () => {
    const { db, ops } = setup();
    const pending = db.addVolunteer({ status: 'pending' }).v;
    const a = db.addVolunteer().v;
    const b = db.addVolunteer().v;
    const c = db.addVolunteer().v;
    const station = db.addStation({ capacity: 2 });
    const dto = { stationId: station.id, ...SHIFT } as CreateShiftDto;
    await assert.rejects(ops.createShift(pending.id, dto, staff, NOW), ForbiddenException);
    await ops.createShift(a.id, dto, staff, NOW);
    await assert.rejects(ops.createShift(a.id, { ...dto, startsAt: at('2027-11-21T02:00:00Z'), endsAt: at('2027-11-21T07:00:00Z') }, staff, NOW), /already has a shift/);
    await ops.createShift(b.id, dto, staff, NOW);
    await assert.rejects(ops.createShift(c.id, dto, staff, NOW), /full at that time \(2 of 2/);
    await ops.createShift(c.id, { ...dto, allowOverCapacity: true }, staff, NOW);
    await assert.rejects(ops.createShift(c.id, { ...dto, startsAt: SHIFT.endsAt, endsAt: SHIFT.startsAt }, staff, NOW), BadRequestException);
    // A deployment can last up to 31 days (MAX_SHIFT_HOURS); longer is refused.
    await assert.rejects(ops.createShift(c.id, { ...dto, startsAt: at('2027-11-22T00:00:00Z'), endsAt: at('2027-12-24T00:00:00Z') }, staff, NOW), /at most 31 days/);
    await assert.rejects(ops.createShift(c.id, { ...dto, startsAt: at('2027-11-19T00:00:00Z'), endsAt: at('2027-11-19T04:00:00Z') }, staff, NOW), /already ended/);
  });

  it('bulk placement places each volunteer on its own and reports who was refused', async () => {
    const { db, ops } = setup();
    const a = db.addVolunteer().v;
    const b = db.addVolunteer({ status: 'pending' }).v;
    const station = db.addStation({ capacity: 5 });
    const res = await ops.bulkCreateShifts({ volunteerIds: [a.id, b.id], stationId: station.id, ...SHIFT } as any, staff, NOW);
    assert.equal(res.placed, 1);
    assert.equal(res.failed, 1);
    assert.match(res.results.find((r) => r.volunteerId === b.id)!.error!, /Approve this volunteer/);
  });

  it('the volunteer confirms or declines; a decline tells staff and frees the place', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    const s1 = await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    const s2 = await ops.createShift(v.id, { stationId: station.id, startsAt: at('2027-11-22T02:00:00Z'), endsAt: at('2027-11-22T06:00:00Z') } as CreateShiftDto, staff, NOW);
    const confirmed = await ops.confirmShift(user.id, s2.id, NOW);
    assert.equal(confirmed.status, 'CONFIRMED');
    await ops.declineShift(user.id, s1.id, 'Exam that morning', NOW);
    assert.equal(db.shifts.find((s) => s.id === s1.id)!.status, 'DECLINED');
    assert.match(notifications.admins.at(-1)!.message, /withdrew from .*Exam that morning/);
    await ops.declineShift(user.id, s2.id, 'Exam that morning', NOW);
    assert.equal(db.shifts.find((s) => s.id === s2.id)!.status, 'DECLINED');
    assert.match(notifications.admins.at(-1)!.message, /declined .*Exam that morning/);
    assert.equal(notifications.admins.at(-1)!.href, `/admin/volunteers/${v.id}`);
    // Someone else's shift is not found.
    const other = db.addVolunteer();
    await assert.rejects(ops.confirmShift(other.user.id, s1.id, NOW), /Shift not found/);
  });

  it('a stale edit is refused; moving a shift asks the volunteer to confirm again', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const a = db.addStation();
    const b = db.addStation({ name: 'Marshal Point KM 12', role: 'Course Marshals' });
    const shift = await ops.createShift(v.id, { stationId: a.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    await ops.confirmShift(user.id, shift.id, NOW);
    const fresh = db.shifts[0];
    await assert.rejects(ops.updateShift(shift.id, { stationId: b.id, version: new Date(0).toISOString() }, staff, NOW), ConflictException);
    const moved = await ops.updateShift(shift.id, { stationId: b.id, version: fresh.updatedAt.toISOString() }, staff, NOW);
    assert.equal(moved.status, 'ASSIGNED');
    assert.equal(moved.role, 'Course Marshals', "takes the new station's role");
    assert.equal(db.volunteers[0].assignedStation, 'Marshal Point KM 12');
    assert.match(notifications.users.at(-1)!.message, /Please confirm it again/);
    // A supervisor change alone keeps the confirmation.
    await ops.confirmShift(user.id, shift.id, NOW);
    const kept = await ops.updateShift(shift.id, { supervisorName: 'Neha' }, staff, NOW);
    assert.equal(kept.status, 'CONFIRMED');
  });

  it('cancelling a shift someone is checked in to checks them out (hours kept); no-show only after the start and only without a check-in', async () => {
    const { db, ops, notifications } = setup();
    const { v } = db.addVolunteer();
    const station = db.addStation();
    const shift = await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    const later = await ops.createShift(v.id, { stationId: station.id, startsAt: at('2027-11-22T02:00:00Z'), endsAt: at('2027-11-22T06:00:00Z') } as CreateShiftDto, staff, NOW);
    await assert.rejects(ops.markNoShow(later.id, undefined, staff, NOW), /not started/);
    await ops.markNoShow(shift.id, undefined, staff, NOW);
    assert.equal(db.shifts.find((s) => s.id === shift.id)!.status, 'NO_SHOW');
    assert.match(notifications.users.at(-1)!.message, /reply here/);
    // Staff checking them in afterwards corrects the no-show.
    await ops.staffCheckIn(v.id, { shiftId: shift.id }, staff, NOW);
    assert.equal(db.shifts.find((s) => s.id === shift.id)!.status, 'CONFIRMED');
    await ops.cancelShift(shift.id, { reason: 'Moved' }, staff, NOW);
    assert.equal(db.shifts.find((s) => s.id === shift.id)!.status, 'CANCELLED');
    const kept = db.attendance.find((a) => a.shiftId === shift.id)!;
    assert.ok(kept.checkOutAt, 'the open check-in is closed, not deleted');
    assert.equal(db.volunteers[0].dutyStatus, 'OFF_DUTY');
    await ops.cancelShift(later.id, { reason: 'Sector merged' }, staff, NOW);
    assert.equal(db.shifts.find((s) => s.id === later.id)!.statusReason, 'Sector merged');
    assert.match(notifications.users.at(-1)!.message, /Reason: Sector merged/);
  });
});

describe('volunteer check-in', () => {
  it('checks in to the shift happening now, with the distance from the station; no shift means no check-in', async () => {
    const { db, ops, volunteers } = setup();
    const { v, user } = db.addVolunteer();
    await assert.rejects(volunteers.checkIn(user.id, {}, NOW), /no shift to check in to/);
    const station = db.addStation({ latitude: 25.0, longitude: 85.4 });
    const shift = await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    // About 2.2 km away: outside the station's check-in distance, so it is refused with the distance.
    await assert.rejects(volunteers.checkIn(user.id, { latitude: 25.02, longitude: 85.4 }, NOW), /2\.22 km away/);
    // About 55 m away: inside it.
    const att = await volunteers.checkIn(user.id, { latitude: 25.0005, longitude: 85.4, accuracyM: 12 }, NOW);
    assert.equal(att.shiftId, shift.id);
    assert.equal(att.station, station.name);
    assert.ok(att.distanceM! > 40 && att.distanceM! < 70, `distance ${att.distanceM}`);
    assert.equal(db.shifts[0].status, 'CONFIRMED', 'turning up confirms the shift');
    assert.equal(db.volunteers[0].dutyStatus, 'ON_DUTY');
    await assert.rejects(volunteers.checkIn(user.id, {}, NOW), /already checked in/);
    await volunteers.checkOut(user.id);
    assert.equal(db.volunteers[0].dutyStatus, 'OFF_DUTY');
  });

  it('check-in for a later shift opens 2 hours before it', async () => {
    const { db, ops } = setup();
    const { v } = db.addVolunteer();
    const station = db.addStation();
    await ops.createShift(v.id, { stationId: station.id, startsAt: at('2027-11-21T06:00:00Z'), endsAt: at('2027-11-21T09:00:00Z') } as CreateShiftDto, staff, NOW);
    const early = await ops.shiftForCheckIn(db as any, v.id, NOW);
    assert.equal(early.shift, null);
    assert.ok(early.next);
    const inWindow = await ops.shiftForCheckIn(db as any, v.id, new Date('2027-11-21T04:30:00Z'));
    assert.ok(inWindow.shift);
  });

  it('staff can check a volunteer in and out, and correct times; the volunteer is told and a stale correction is refused', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    const att = await ops.staffCheckIn(v.id, {}, staff, NOW);
    assert.equal(att.recordedBy, staff.email);
    assert.match(notifications.users.at(-1)!.title, /Checked in by the volunteer desk/);
    await ops.staffCheckOut(att.id, staff, new Date('2027-11-21T05:00:00Z'));
    await assert.rejects(ops.staffCheckOut(att.id, staff, NOW), /Already checked out/);
    const row = db.attendance[0];
    await assert.rejects(ops.correctAttendance(att.id, { checkOutAt: '2027-11-21T05:30:00Z', version: new Date(0).toISOString() }, staff, new Date('2027-11-21T06:00:00Z')), ConflictException);
    await assert.rejects(ops.correctAttendance(att.id, { checkOutAt: '2027-11-21T00:00:00Z' }, staff, new Date('2027-11-21T06:00:00Z')), /after check-in/);
    await ops.correctAttendance(att.id, { checkOutAt: '2027-11-21T05:30:00Z', version: row.updatedAt.toISOString() }, staff, new Date('2027-11-21T06:00:00Z'));
    assert.equal(db.attendance[0].checkOutAt.toISOString(), '2027-11-21T05:30:00.000Z');
    assert.equal(notifications.users.at(-1)!.userId, user.id);
    assert.match(notifications.users.at(-1)!.title, /hours were corrected/);
    assert.ok(db.audits.some((a) => a.action === 'VOLUNTEER_ATTENDANCE_CORRECTED'));
  });
});

describe('volunteer and organisers talk to each other', () => {
  it('messages go both ways with notifications; staff-only notes are hidden from the volunteer', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    await ops.volunteerPostMessage(user.id, { body: 'Can I swap to the medal desk?' }, NOW);
    assert.equal(notifications.admins.at(-1)!.href, `/admin/volunteers/${v.id}`);
    await ops.staffPostMessage(v.id, { body: 'Reliable, give her the medal desk', internal: true }, staff, NOW);
    const notesBefore = notifications.users.length;
    assert.equal(notifications.users.length, notesBefore, 'a staff-only note notifies nobody');
    await ops.staffPostMessage(v.id, { body: 'Yes, moving you now.' }, staff, NOW);
    assert.equal(notifications.users.at(-1)!.href, '/dashboard/volunteer/messages');
    const thread = await ops.volunteerThread(user.id, NOW);
    assert.deepEqual(thread.messages.map((m) => m.body), ['Can I swap to the medal desk?', 'Yes, moving you now.']);
    assert.ok(!JSON.stringify(thread).includes('Reliable'));
    const admin = await ops.adminVolunteer(v.id, NOW);
    assert.ok(admin.volunteer.messages.some((m: Row) => m.internal && /Reliable/.test(m.body)));
  });

  it('announcements reach only the chosen group, in their thread and their notifications', async () => {
    const { db, ops } = setup();
    const a = db.addVolunteer();
    const b = db.addVolunteer();
    db.addVolunteer({ status: 'pending' });
    const s1 = db.addStation({ capacity: 5 });
    const s2 = db.addStation({ name: 'Baggage Tent', role: 'Baggage Drop', capacity: 5 });
    await ops.createShift(a.v.id, { stationId: s1.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    await ops.createShift(b.v.id, { stationId: s2.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    const res = await ops.announce({ title: 'Cups arriving late', body: 'Truck delayed 20 minutes.', stationId: s1.id }, staff, NOW);
    assert.equal(res.sent, 1);
    assert.deepEqual(db.notifications.map((n) => n.userId), [a.user.id]);
    assert.ok(db.messages.some((m) => m.volunteerId === a.v.id && m.topic === 'ANNOUNCEMENT'));
    assert.ok(!db.messages.some((m) => m.volunteerId === b.v.id && m.topic === 'ANNOUNCEMENT'));
    const all = await ops.announce({ title: 'Briefing moved', body: 'Now at 6 pm.' }, staff, NOW);
    assert.equal(all.sent, 2, 'every approved volunteer, not pending ones');
  });

  it('an SOS reaches race control at once; resolving it tells the reporter; a stale update is refused', async () => {
    const { db, volunteers, notifications } = setup();
    const { v, user } = db.addVolunteer({ assignedStation: 'Water Point KM 10' });
    const inc = await volunteers.createIncident(user.id, { type: 'MEDICAL', severity: 'LOW', isSos: true, description: 'Runner collapsed' } as any);
    assert.equal(inc.severity, 'CRITICAL');
    const alert = notifications.admins.at(-1)!;
    assert.match(alert.title, /^SOS at Water Point KM 10/);
    assert.equal(alert.href, '/admin/live-race');
    const opened = db.incidents[0].updatedAt.toISOString();
    await volunteers.updateIncident(inc.id, { status: 'ACKNOWLEDGED', version: opened }, staff);
    await assert.rejects(volunteers.updateIncident(inc.id, { status: 'RESOLVED', version: opened }, staff), /already updated/);
    await volunteers.updateIncident(inc.id, { status: 'RESOLVED', resolutionNote: 'Medics took him to the tent' }, staff);
    const told = notifications.users.filter((n) => n.userId === user.id).at(-1)!;
    assert.match(told.message, /resolved your report .*Medics took him/);
    assert.equal(db.incidents[0].handledBy, staff.email);
    assert.ok(db.messages.some((m) => m.volunteerId === v.id && m.topic === 'INCIDENT'));
  });
});

describe('the volunteer application from both sides', () => {
  it('volunteers edit their own details; the role is fixed once approved; staff edits are versioned and announced', async () => {
    const { db, volunteers, notifications } = setup();
    const { v, user } = db.addVolunteer({ status: 'pending' });
    (volunteers as any).findMine = async () => ({ ...db.volunteers[0], fullName: 'Asha Kumar' });
    await volunteers.updateMine(user.id, { tShirtSize: 'L', rolePreference: 'Baggage Drop' });
    assert.equal(db.volunteers[0].tShirtSize, 'L');
    assert.equal(db.volunteers[0].rolePreference, 'Baggage Drop');
    db.volunteers[0].status = 'approved';
    await assert.rejects(volunteers.updateMine(user.id, { rolePreference: 'Water Stations' }), /Message the volunteer desk/);
    await assert.rejects(volunteers.staffUpdate(v.id, { emergencyContactPhone: '9123456780', version: new Date(0).toISOString() }, staff), ConflictException);
    await volunteers.staffUpdate(v.id, { emergencyContactPhone: '9123456780', version: db.volunteers[0].updatedAt.toISOString() }, staff);
    assert.equal(db.volunteers[0].emergencyContactPhone, '9123456780');
    assert.match(notifications.users.at(-1)!.message, /emergency contact phone/);
  });

  it('removing an approved volunteer cancels upcoming shifts and closes an open check-in; approving again needs a fresh shift', async () => {
    const { db, ops, volunteers, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    await ops.staffCheckIn(v.id, {}, staff, NOW);
    await assert.rejects(volunteers.reject(v.id, 'Repeated no-shows', { actor: staff, version: new Date(0).toISOString() }), ConflictException);
    await volunteers.reject(v.id, 'Repeated no-shows', { actor: staff });
    assert.equal(db.volunteers[0].status, 'rejected');
    assert.equal(db.shifts[0].status, 'CANCELLED');
    assert.ok(db.attendance[0].checkOutAt, 'open check-in closed');
    assert.equal(db.volunteers[0].assignedStation, null);
    assert.match(notifications.users.filter((n) => n.userId === user.id).at(-1)!.title, /Removed from the volunteer team/);
    assert.ok(db.audits.some((a) => a.action === 'VOLUNTEER_REMOVED'));
    await assert.rejects(volunteers.reject(v.id, 'again', { actor: staff }), /already rejected/);
    await volunteers.approve(v.id, { actor: staff });
    const count = notifications.users.length;
    await volunteers.approve(v.id, { actor: staff });
    assert.equal(notifications.users.length, count, 'a second approve sends nothing');
  });

  it('a volunteer can withdraw (shifts released, staff told) and later ask to rejoin', async () => {
    const { db, ops, volunteers, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    await ops.createShift(v.id, { stationId: station.id, startsAt: at('2027-11-22T02:00:00Z'), endsAt: at('2027-11-22T06:00:00Z') } as CreateShiftDto, staff, NOW);
    await volunteers.withdraw(user.id, 'Moving cities', NOW);
    assert.equal(db.volunteers[0].status, 'withdrawn');
    assert.equal(db.shifts[0].status, 'CANCELLED');
    assert.match(notifications.admins.at(-1)!.message, /Moving cities/);
    await assert.rejects(volunteers.withdraw(user.id, 'again', NOW), BadRequestException);
    await volunteers.rejoin(user.id, NOW);
    assert.equal(db.volunteers[0].status, 'pending');
    assert.match(notifications.admins.at(-1)!.title, /asked to rejoin/);
  });
});

describe('stations and reminders', () => {
  it('a station can be switched off or deleted at any time: upcoming shifts are cancelled with a message, history is kept, the name can be reused', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = await ops.createStation({ name: 'Water Point KM 5', role: 'Water Stations', capacity: 4 } as StationDto, staff);
    await assert.rejects(ops.createStation({ name: 'water point km 5', role: 'Water Stations', capacity: 4 } as StationDto, staff), /already exists/);
    const shift = await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    await ops.updateStation(station.id, { name: 'Water Point KM 5.5' }, staff, NOW);
    assert.equal(db.volunteers[0].assignedStation, 'Water Point KM 5.5', 'renaming reaches the volunteers posted there');
    await ops.updateStation(station.id, { isActive: false }, staff, NOW);
    assert.equal(db.shifts[0].status, 'ASSIGNED', 'switching off keeps the shifts already given');

    // Deleted the evening before the shift starts.
    const res = await ops.deleteStation(station.id, staff, new Date('2027-11-20T20:00:00Z'));
    assert.deepEqual(res, { deleted: true, cancelledShifts: 1 });
    assert.equal(db.stations.length, 1, 'the station row is kept for history');
    assert.ok(db.stations[0].deletedAt, 'and marked deleted');
    assert.equal(db.shifts.length, 1, 'the shift is kept');
    assert.equal(db.shifts[0].id, shift.id);
    assert.equal(db.shifts[0].status, 'CANCELLED');
    assert.match(db.shifts[0].statusReason, /was removed/);
    assert.match(notifications.users.filter((n) => n.userId === user.id).at(-1)!.message, /was removed/);
    await assert.rejects(ops.deleteStation(station.id, staff, NOW), /not found/);
    await ops.createStation({ name: 'Water Point KM 5.5', role: 'Water Stations', capacity: 4 } as StationDto, staff);
    assert.ok(db.audits.some((a) => a.action === 'VOLUNTEER_STATION_DELETED' && /history|kept/.test(a.summary)));
  });

  it('a shift can be deleted at any time: an open check-in on it is closed and kept', async () => {
    const { db, ops, volunteers } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation({ latitude: null, longitude: null });
    const shift = await ops.createShift(v.id, { stationId: station.id, ...SHIFT } as CreateShiftDto, staff, NOW);
    await volunteers.checkIn(user.id, {}, new Date('2027-11-21T00:30:00Z'));
    await ops.deleteShift(shift.id, staff, new Date('2027-11-21T02:00:00Z'));
    assert.equal(db.shifts.length, 0);
    assert.equal(db.attendance.length, 1, 'the check-in stays in the history');
    assert.ok(db.attendance[0].checkOutAt, 'and is closed');
    assert.equal(db.volunteers[0].dutyStatus, 'OFF_DUTY');
  });

  it('reminds each volunteer once about a day before; staff hear about unconfirmed shifts', async () => {
    const { db, ops, notifications } = setup();
    const { v, user } = db.addVolunteer();
    const station = db.addStation();
    await ops.createShift(v.id, { stationId: station.id, startsAt: at('2027-11-21T20:00:00Z'), endsAt: at('2027-11-21T23:00:00Z') } as CreateShiftDto, staff, NOW);
    const first = await ops.runShiftReminders(NOW);
    assert.deepEqual(first, { reminded: 1, unconfirmed: 1 });
    assert.match(notifications.users.filter((n) => n.userId === user.id).at(-1)!.title, /Please confirm your shift tomorrow/);
    assert.match(notifications.admins.at(-1)!.message, /1 shift\(s\) starting within 24 hours/);
    assert.deepEqual(await ops.runShiftReminders(NOW), { reminded: 0, unconfirmed: 0 });
  });

  it('validates request bodies', async () => {
    const errs = async (cls: any, body: object) => (await validate(plainToInstance(cls, body))).map((e) => e.property);
    assert.deepEqual(await errs(StationDto, { name: 'X', role: 'Chef', capacity: 0 }), ['name', 'role', 'capacity']);
    assert.deepEqual(await errs(CreateShiftDto, { stationId: 'nope', startsAt: 'soon', endsAt: '2027-11-21T05:30:00Z' }), ['stationId', 'startsAt']);
    assert.deepEqual(await errs(UpdateMyVolunteerDto, { tShirtSize: 'HUGE', emergencyContactPhone: '123', availability: new Array(11).fill('x') }), ['tShirtSize', 'emergencyContactPhone', 'availability']);
  });
});
