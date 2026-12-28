import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, withIdentity } from '../users/users.service';
import {
  AttendanceRegisterQueryDto,
  AttendanceRequestDto,
  DecideAttendanceRequestDto,
  RecordAttendanceDto,
} from './dto/volunteer-attendance.dto';
import { VolunteerOpsService, VolunteerStaffActor, syncPrimaryAssignment } from './volunteer-ops.service';
import {
  AUTO_CHECKOUT_AFTER_MS,
  AttendanceState,
  MAX_EXPORT_ROWS,
  MAX_REGISTER_DAYS,
  REGISTER_PAGE_SIZE,
  RegisterFilter,
  SHIFT_STATUS,
  UNSCHEDULED_REMINDER_MS,
  VOLUNTEER_HREF,
  attendanceState,
  badgeSecret,
  istDay,
  istDayStart,
  logVolunteerEvent,
  matchesFilter,
  verifyBadgeCode,
} from './volunteers.rules';

type Tx = Prisma.TransactionClient;

const DAY_MS = 24 * 3_600_000;
const ADMIN_ATTENDANCE_HREF = '/admin/volunteer-attendance';
const VOLUNTEER_ATTENDANCE_HREF = '/dashboard/volunteer/attendance';
/** Cancelled shifts are removed by staff; declined/withdrawn shifts stay visible on the attendance sheet. */
const NOT_WORKED = [SHIFT_STATUS.CANCELLED];

const fmt = (d: Date | null) =>
  d
    ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
    : 'still on site';
const hoursBetween = (a: Date, b: Date) => Math.max(0, (b.getTime() - a.getTime()) / 3_600_000);
const round1 = (n: number) => Math.round(n * 10) / 10;

const ATTENDANCE_SELECT = {
  id: true,
  volunteerId: true,
  shiftId: true,
  station: true,
  checkInAt: true,
  checkOutAt: true,
  method: true,
  autoCheckedOut: true,
  distanceM: true,
  accuracyM: true,
  recordedBy: true,
  note: true,
  updatedAt: true,
} satisfies Prisma.VolunteerAttendanceSelect;
type AttendanceRow = Prisma.VolunteerAttendanceGetPayload<{ select: typeof ATTENDANCE_SELECT }>;

const PERSON_SELECT = { id: true, assignedRole: true, status: true, user: { select: IDENTITY_SELECT } } satisfies Prisma.VolunteerSelect;

/** One line of the register: a shift with its check-ins, or a check-in made without a shift. */
export interface RegisterRow {
  key: string;
  kind: 'SHIFT' | 'UNSCHEDULED';
  day: string;
  shiftId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  station: string;
  stationDeleted: boolean;
  role: string | null;
  shiftStatus: string | null;
  volunteer: { id: string; fullName: string; phone: string | null; email: string | null; role: string | null };
  attendance: AttendanceRow[];
  checkInAt: Date | null;
  checkOutAt: Date | null;
  hours: number;
  state: AttendanceState;
  late: boolean;
  autoCheckedOut: boolean;
  method: string | null;
  pendingRequest: boolean;
}

/**
 * Volunteer attendance: the register staff read (any day or range, thousands of volunteers, paged and
 * filterable, CSV export), each volunteer's own calendar, correction requests (missed check-in, forgotten
 * check-out, wrong time), the forgotten check-out reminder and automatic check-out, and the signed badge QR check.
 */
@Injectable()
export class VolunteerAttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ops: VolunteerOpsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------------------------

  private notify(userId: string | null | undefined, title: string, message: string, href: string) {
    if (!userId) return Promise.resolve();
    return this.notifications?.notifyUser({ userId, category: 'RACE', title, message, href }).then(() => undefined) ?? Promise.resolve();
  }

  private notifyStaff(title: string, message: string, href: string) {
    return this.notifications?.notifyAdmins({ category: 'RACE', title, message, href }).then(() => undefined) ?? Promise.resolve();
  }

  private async audit(actor: VolunteerStaffActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: String(actor.role), action, targetType: 'VOLUNTEER', targetId, summary: summary.slice(0, 400) },
    });
  }

  private async volunteerForUser(userId: string) {
    const v = await this.prisma.volunteer.findUnique({ where: { userId }, select: PERSON_SELECT });
    if (!v) throw new NotFoundException('You do not have a volunteer registration.');
    return withIdentity(v);
  }

  /** After check-ins change: on duty while one is open, otherwise off duty. */
  private async refreshDuty(tx: Tx, volunteerId: string, now: Date) {
    const open = await tx.volunteerAttendance.count({ where: { volunteerId, checkOutAt: null } });
    await tx.volunteer.update({ where: { id: volunteerId }, data: { dutyStatus: open ? 'ON_DUTY' : 'OFF_DUTY', dutyStatusAt: now } });
    await syncPrimaryAssignment(tx, volunteerId, now);
  }

  private parseTimes(checkInRaw: string, checkOutRaw: string | undefined | null, now: Date) {
    const checkInAt = new Date(checkInRaw);
    const checkOutAt = checkOutRaw ? new Date(checkOutRaw) : null;
    if (Number.isNaN(checkInAt.getTime()) || (checkOutAt && Number.isNaN(checkOutAt.getTime()))) throw new BadRequestException('Enter valid times.');
    const soon = now.getTime() + 5 * 60_000;
    if (checkInAt.getTime() > soon || (checkOutAt && checkOutAt.getTime() > soon)) throw new BadRequestException('Times cannot be in the future.');
    if (checkOutAt && checkOutAt <= checkInAt) throw new BadRequestException('Check-out must be after check-in.');
    if (checkOutAt && checkOutAt.getTime() - checkInAt.getTime() > DAY_MS) throw new BadRequestException('One check-in cannot last more than 24 hours.');
    return { checkInAt, checkOutAt };
  }

  /** "from".."to" in India time, defaulting to today, at most MAX_REGISTER_DAYS long. */
  private range(from: string | undefined, to: string | undefined, now: Date) {
    const f = from ?? istDay(now);
    let t = to ?? f;
    if (t < f) t = f;
    const start = istDayStart(f);
    let end = new Date(istDayStart(t).getTime() + DAY_MS);
    if (end.getTime() - start.getTime() > MAX_REGISTER_DAYS * DAY_MS) {
      end = new Date(start.getTime() + MAX_REGISTER_DAYS * DAY_MS);
      t = istDay(new Date(end.getTime() - 1));
    }
    return { from: f, to: t, start, end };
  }

  // ---------------------------------------------------------------------------------------------
  // Register (staff) and calendar (volunteer)
  // ---------------------------------------------------------------------------------------------

  /** Every shift (and check-in without a shift) in the range, matching the search, as register rows. */
  private async buildRows(
    filter: { start: Date; end: Date; stationId?: string; volunteerId?: string; q?: string },
    now: Date,
  ): Promise<RegisterRow[]> {
    const q = filter.q?.trim();
    const person: Prisma.VolunteerWhereInput | undefined = q
      ? {
          user: {
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q } },
            ],
          },
        }
      : undefined;
    const [shifts, loose, pending] = await Promise.all([
      this.prisma.volunteerShift.findMany({
        where: {
          startsAt: { gte: filter.start, lt: filter.end },
          status: { notIn: NOT_WORKED },
          ...(filter.stationId ? { stationId: filter.stationId } : {}),
          ...(filter.volunteerId ? { volunteerId: filter.volunteerId } : {}),
          ...(person ? { volunteer: person } : {}),
        },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          role: true,
          status: true,
          station: { select: { name: true, deletedAt: true } },
          volunteer: { select: PERSON_SELECT },
          attendance: { select: ATTENDANCE_SELECT, orderBy: { checkInAt: 'asc' } },
        },
        orderBy: { startsAt: 'asc' },
      }),
      filter.stationId
        ? []
        : this.prisma.volunteerAttendance.findMany({
            where: {
              shiftId: null,
              checkInAt: { gte: filter.start, lt: filter.end },
              ...(filter.volunteerId ? { volunteerId: filter.volunteerId } : {}),
              ...(person ? { volunteer: person } : {}),
            },
            select: { ...ATTENDANCE_SELECT, volunteer: { select: PERSON_SELECT } },
            orderBy: { checkInAt: 'asc' },
          }),
      this.prisma.volunteerAttendanceRequest.findMany({
        where: { status: 'PENDING', ...(filter.volunteerId ? { volunteerId: filter.volunteerId } : {}) },
        select: { shiftId: true, attendanceId: true },
      }),
    ]);
    const pendingShift = new Set(pending.map((p) => p.shiftId).filter(Boolean));
    const pendingAttendance = new Set(pending.map((p) => p.attendanceId).filter(Boolean));
    const who = (v: Prisma.VolunteerGetPayload<{ select: typeof PERSON_SELECT }>) => {
      const p = withIdentity(v);
      return { id: p.id, fullName: p.fullName, phone: p.phone ?? null, email: p.email ?? null, role: p.assignedRole ?? null };
    };
    const summarise = (records: AttendanceRow[]) => {
      const closed = records.filter((r) => r.checkOutAt);
      return {
        checkInAt: records[0]?.checkInAt ?? null,
        checkOutAt: records.length && closed.length === records.length ? closed[closed.length - 1].checkOutAt : null,
        hours: round1(closed.reduce((s, r) => s + hoursBetween(r.checkInAt, r.checkOutAt!), 0)),
        autoCheckedOut: records.some((r) => r.autoCheckedOut),
        method: records.length ? [...new Set(records.map((r) => r.method))].join('+') : null,
      };
    };

    const rows: RegisterRow[] = shifts.map((s) => {
      const { state, late } = attendanceState(s, s.attendance, now);
      return {
        key: `s:${s.id}`,
        kind: 'SHIFT',
        day: istDay(s.startsAt),
        shiftId: s.id,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        station: s.station.name,
        stationDeleted: Boolean(s.station.deletedAt),
        role: s.role,
        shiftStatus: s.status,
        volunteer: who(s.volunteer),
        attendance: s.attendance,
        ...summarise(s.attendance),
        state,
        late,
        pendingRequest: pendingShift.has(s.id) || s.attendance.some((a) => pendingAttendance.has(a.id)),
      };
    });
    for (const a of loose) {
      const { volunteer, ...record } = a;
      const { state } = attendanceState(null, [record], now);
      rows.push({
        key: `a:${a.id}`,
        kind: 'UNSCHEDULED',
        day: istDay(a.checkInAt),
        shiftId: null,
        startsAt: null,
        endsAt: null,
        station: a.station ?? 'No shift',
        stationDeleted: false,
        role: null,
        shiftStatus: null,
        volunteer: who(volunteer),
        attendance: [record],
        ...summarise([record]),
        state,
        late: false,
        pendingRequest: pendingAttendance.has(a.id),
      });
    }
    return rows;
  }

  private static summary(rows: RegisterRow[]) {
    const shiftRows = rows.filter((r) => r.kind === 'SHIFT');
    const count = (pred: (r: RegisterRow) => boolean) => rows.filter(pred).length;
    return {
      volunteers: new Set(rows.map((r) => r.volunteer.id)).size,
      scheduled: shiftRows.length,
      present: count((r) => matchesFilter(r, 'present')),
      late: count((r) => r.late),
      absent: count((r) => matchesFilter(r, 'absent')),
      onDuty: count((r) => r.state === 'ON_DUTY'),
      noCheckout: count((r) => r.state === 'NO_CHECKOUT'),
      autoCheckedOut: count((r) => r.autoCheckedOut),
      upcoming: count((r) => r.state === 'UPCOMING'),
      hours: round1(rows.reduce((s, r) => s + r.hours, 0)),
    };
  }

  /** One line per volunteer over the range: shifts, attended, late, absent, hours. */
  private static byVolunteer(rows: RegisterRow[]) {
    const map = new Map<string, { volunteer: RegisterRow['volunteer']; shifts: number; present: number; late: number; absent: number; noCheckout: number; hours: number; lastCheckInAt: Date | null }>();
    for (const r of rows) {
      const m = map.get(r.volunteer.id) ?? { volunteer: r.volunteer, shifts: 0, present: 0, late: 0, absent: 0, noCheckout: 0, hours: 0, lastCheckInAt: null };
      if (r.kind === 'SHIFT') m.shifts++;
      if (matchesFilter(r, 'present')) m.present++;
      if (r.late) m.late++;
      if (matchesFilter(r, 'absent')) m.absent++;
      if (matchesFilter(r, 'no_checkout')) m.noCheckout++;
      m.hours = round1(m.hours + r.hours);
      if (r.checkInAt && (!m.lastCheckInAt || r.checkInAt > m.lastCheckInAt)) m.lastCheckInAt = r.checkInAt;
      map.set(r.volunteer.id, m);
    }
    return [...map.values()].sort((a, b) => a.volunteer.fullName.localeCompare(b.volunteer.fullName));
  }

  private static sortRows(rows: RegisterRow[]) {
    return rows.sort(
      (a, b) =>
        b.day.localeCompare(a.day) ||
        (a.startsAt ?? a.checkInAt ?? new Date(0)).getTime() - (b.startsAt ?? b.checkInAt ?? new Date(0)).getTime() ||
        a.volunteer.fullName.localeCompare(b.volunteer.fullName),
    );
  }

  /** The staff register: summary cards for the range, then one page of records or of volunteers. */
  async register(query: AttendanceRegisterQueryDto, now = new Date()) {
    const { from, to, start, end } = this.range(query.from, query.to, now);
    const status: RegisterFilter = query.status ?? 'all';
    const view = query.view ?? 'records';
    const page = Math.max(1, query.page ?? 1);
    const [all, stations, pendingRequests] = await Promise.all([
      this.buildRows({ start, end, stationId: query.stationId, volunteerId: query.volunteerId, q: query.q }, now),
      this.prisma.volunteerStation.findMany({ where: { deletedAt: null }, orderBy: [{ kmMark: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
      this.prisma.volunteerAttendanceRequest.count({ where: { status: 'PENDING' } }),
    ]);
    const summary = VolunteerAttendanceService.summary(all);
    const filtered = VolunteerAttendanceService.sortRows(all.filter((r) => matchesFilter(r, status)));
    const slice = <T>(list: T[]) => list.slice((page - 1) * REGISTER_PAGE_SIZE, page * REGISTER_PAGE_SIZE);
    const base = { from, to, status, view, page, pageSize: REGISTER_PAGE_SIZE, summary, stations, pendingRequests };
    if (view === 'volunteers') {
      const people = VolunteerAttendanceService.byVolunteer(filtered);
      return { ...base, total: people.length, volunteers: slice(people), rows: [] as RegisterRow[] };
    }
    return { ...base, total: filtered.length, rows: slice(filtered), volunteers: [] as ReturnType<typeof VolunteerAttendanceService.byVolunteer> };
  }

  /** Everything matching the filters, for a CSV download (records or one line per volunteer). */
  async exportRows(query: AttendanceRegisterQueryDto, now = new Date()) {
    const { from, to, start, end } = this.range(query.from, query.to, now);
    const status: RegisterFilter = query.status ?? 'all';
    const all = await this.buildRows({ start, end, stationId: query.stationId, volunteerId: query.volunteerId, q: query.q }, now);
    const filtered = VolunteerAttendanceService.sortRows(all.filter((r) => matchesFilter(r, status)));
    const truncated = filtered.length > MAX_EXPORT_ROWS;
    if (query.view === 'volunteers') {
      const people = VolunteerAttendanceService.byVolunteer(filtered);
      return { from, to, view: 'volunteers' as const, truncated: people.length > MAX_EXPORT_ROWS, volunteers: people.slice(0, MAX_EXPORT_ROWS), rows: [] as RegisterRow[] };
    }
    return { from, to, view: 'records' as const, truncated, rows: filtered.slice(0, MAX_EXPORT_ROWS), volunteers: [] };
  }

  /** One volunteer's month as a calendar: each shift (and check-in) with how it went, plus their requests. */
  async calendar(volunteerId: string, month: string | undefined, now = new Date()) {
    const m = month ?? istDay(now).slice(0, 7);
    const first = `${m}-01`;
    const [y, mo] = m.split('-').map(Number);
    const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`;
    const start = istDayStart(first);
    const end = istDayStart(next);
    const v = await this.prisma.volunteer.findUnique({ where: { id: volunteerId }, select: PERSON_SELECT });
    if (!v) throw new NotFoundException('Volunteer not found.');
    const [rows, requests, allClosed] = await Promise.all([
      this.buildRows({ start, end, volunteerId }, now),
      this.prisma.volunteerAttendanceRequest.findMany({ where: { volunteerId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.volunteerAttendance.findMany({ where: { volunteerId, checkOutAt: { not: null } }, select: { checkInAt: true, checkOutAt: true } }),
    ]);
    const p = withIdentity(v);
    return {
      month: m,
      today: istDay(now),
      volunteer: { id: p.id, fullName: p.fullName, phone: p.phone ?? null, email: p.email ?? null, role: p.assignedRole ?? null, status: p.status },
      rows: VolunteerAttendanceService.sortRows(rows).reverse(),
      summary: VolunteerAttendanceService.summary(rows),
      totalHours: round1(allClosed.reduce((s, a) => s + hoursBetween(a.checkInAt, a.checkOutAt!), 0)),
      requests,
    };
  }

  async myCalendar(userId: string, month: string | undefined, now = new Date()) {
    const v = await this.volunteerForUser(userId);
    return this.calendar(v.id, month, now);
  }

  // ---------------------------------------------------------------------------------------------
  // Correction requests
  // ---------------------------------------------------------------------------------------------

  /** The volunteer asks the desk to fix their attendance; staff are told at once. */
  async createRequest(userId: string, dto: AttendanceRequestDto, now = new Date()) {
    const v = await this.volunteerForUser(userId);
    const { checkInAt, checkOutAt } = this.parseTimes(dto.checkInAt, dto.checkOutAt, now);
    let kind: string;
    let shiftId: string | null = null;
    let attendanceId: string | null = null;
    let station: string | null = null;
    if (dto.attendanceId) {
      const a = await this.prisma.volunteerAttendance.findUnique({ where: { id: dto.attendanceId } });
      if (!a || a.volunteerId !== v.id) throw new NotFoundException('Check-in not found.');
      attendanceId = a.id;
      shiftId = a.shiftId;
      station = a.station;
      kind = !a.checkOutAt || a.autoCheckedOut ? 'MISSED_CHECK_OUT' : 'WRONG_TIME';
    } else if (dto.shiftId) {
      const s = await this.prisma.volunteerShift.findUnique({ where: { id: dto.shiftId }, include: { station: { select: { name: true } } } });
      if (!s || s.volunteerId !== v.id) throw new NotFoundException('Shift not found.');
      if (s.startsAt > now) throw new BadRequestException('This shift has not started yet.');
      shiftId = s.id;
      station = s.station.name;
      kind = 'MISSED_CHECK_IN';
    } else {
      throw new BadRequestException('Choose the shift or the check-in to fix.');
    }
    const duplicate = await this.prisma.volunteerAttendanceRequest.findFirst({
      where: { volunteerId: v.id, status: 'PENDING', ...(attendanceId ? { attendanceId } : { shiftId, attendanceId: null }) },
    });
    if (duplicate) throw new ConflictException('You already sent a request for this. The volunteer desk will answer it soon.');
    const request = await this.prisma.volunteerAttendanceRequest.create({
      data: { volunteerId: v.id, shiftId, attendanceId, kind, station, requestedCheckIn: checkInAt, requestedCheckOut: checkOutAt!, reason: dto.reason.trim() },
    });
    const what = kind === 'MISSED_CHECK_IN' ? 'missed check-in' : kind === 'MISSED_CHECK_OUT' ? 'forgotten check-out' : 'wrong time';
    const line = `Attendance correction requested (${what}) at ${station ?? 'their station'}: ${fmt(checkInAt)} to ${fmt(checkOutAt)}. Reason: ${request.reason}`;
    await logVolunteerEvent(this.prisma, v.id, line, 'ATTENDANCE', request.id);
    await this.notifyStaff('Attendance correction request', `${v.fullName}: ${line}`, `${ADMIN_ATTENDANCE_HREF}?tab=requests`);
    return request;
  }

  /** Requests for staff: waiting ones first (oldest first), then recently decided ones. */
  async listRequests(status: string | undefined) {
    const where: Prisma.VolunteerAttendanceRequestWhereInput = status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status) ? { status } : {};
    const rows = await this.prisma.volunteerAttendanceRequest.findMany({
      where,
      include: {
        volunteer: { select: PERSON_SELECT },
        shift: { select: { id: true, startsAt: true, endsAt: true, role: true, station: { select: { name: true } } } },
        attendance: { select: { id: true, checkInAt: true, checkOutAt: true, autoCheckedOut: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const out = rows.map(({ volunteer, ...r }) => {
      const p = withIdentity(volunteer);
      return { ...r, volunteer: { id: p.id, fullName: p.fullName, phone: p.phone ?? null, email: p.email ?? null } };
    });
    return [...out.filter((r) => r.status === 'PENDING').reverse(), ...out.filter((r) => r.status !== 'PENDING')];
  }

  /** Writes attendance with given times: updates a check-in, or adds one for a shift (missed check-in). */
  private async applyTimes(
    tx: Tx,
    input: { volunteerId: string; attendanceId?: string | null; shiftId?: string | null; checkInAt: Date; checkOutAt: Date | null; actorEmail: string; note: string },
    now: Date,
  ) {
    let id: string;
    if (input.attendanceId) {
      const a = await tx.volunteerAttendance.findUnique({ where: { id: input.attendanceId } });
      if (!a) throw new NotFoundException('That check-in no longer exists.');
      await tx.volunteerAttendance.update({
        where: { id: a.id },
        data: { checkInAt: input.checkInAt, checkOutAt: input.checkOutAt, autoCheckedOut: false, recordedBy: input.actorEmail, note: input.note.slice(0, 200) },
      });
      id = a.id;
    } else {
      if (!input.checkOutAt) {
        const open = await tx.volunteerAttendance.count({ where: { volunteerId: input.volunteerId, checkOutAt: null } });
        if (open) throw new ConflictException('This volunteer is already checked in. Check them out first, or give a check-out time.');
      }
      const shift = input.shiftId
        ? await tx.volunteerShift.findUnique({ where: { id: input.shiftId }, include: { station: { select: { name: true } } } })
        : null;
      if (input.shiftId && (!shift || shift.volunteerId !== input.volunteerId)) throw new NotFoundException('Shift not found.');
      const created = await tx.volunteerAttendance.create({
        data: {
          volunteerId: input.volunteerId,
          shiftId: shift?.id ?? null,
          station: shift?.station.name ?? null,
          checkInAt: input.checkInAt,
          checkOutAt: input.checkOutAt,
          method: 'MANUAL',
          recordedBy: input.actorEmail,
          note: input.note.slice(0, 200),
        },
      });
      if (shift && shift.status !== SHIFT_STATUS.CONFIRMED && [SHIFT_STATUS.ASSIGNED, SHIFT_STATUS.NO_SHOW].includes(shift.status as never)) {
        await tx.volunteerShift.update({ where: { id: shift.id }, data: { status: SHIFT_STATUS.CONFIRMED, respondedAt: shift.respondedAt ?? now } });
      }
      id = created.id;
    }
    await this.refreshDuty(tx, input.volunteerId, now);
    return id;
  }

  async approveRequest(id: string, dto: DecideAttendanceRequestDto, actor: VolunteerStaffActor, now = new Date()) {
    const req = await this.prisma.volunteerAttendanceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Request not found.');
    if (req.status !== 'PENDING') throw new ConflictException('This request was already answered.');
    const { checkInAt, checkOutAt } = this.parseTimes(dto.checkInAt ?? req.requestedCheckIn.toISOString(), dto.checkOutAt ?? req.requestedCheckOut.toISOString(), now);
    const note = dto.note?.trim() || null;
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerAttendanceRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'APPROVED', decidedBy: actor.email, decidedAt: now, decisionNote: note },
      });
      if (claimed.count === 0) throw new ConflictException('This request was already answered.');
      const attendanceId = await this.applyTimes(
        tx,
        { volunteerId: req.volunteerId, attendanceId: req.attendanceId, shiftId: req.attendanceId ? null : req.shiftId, checkInAt, checkOutAt, actorEmail: actor.email, note: 'Correction request approved' },
        now,
      );
      if (!req.attendanceId) await tx.volunteerAttendanceRequest.update({ where: { id }, data: { attendanceId } });
    });
    const v = withIdentity((await this.prisma.volunteer.findUnique({ where: { id: req.volunteerId }, select: { ...PERSON_SELECT, userId: true } }))!);
    const line = `Your attendance correction was approved: ${req.station ?? 'your station'}, ${fmt(checkInAt)} to ${fmt(checkOutAt)}.${note ? ` Note: ${note}` : ''}`;
    await logVolunteerEvent(this.prisma, req.volunteerId, line, 'ATTENDANCE', id);
    await this.notify(v.userId, 'Attendance correction approved', line, VOLUNTEER_ATTENDANCE_HREF);
    await this.audit(actor, 'VOLUNTEER_ATTENDANCE_REQUEST_APPROVED', `${v.fullName}: ${fmt(checkInAt)} to ${fmt(checkOutAt)} (${req.kind})`, req.volunteerId);
    return { approved: true };
  }

  async rejectRequest(id: string, dto: DecideAttendanceRequestDto, actor: VolunteerStaffActor, now = new Date()) {
    const note = dto.note?.trim();
    if (!note) throw new BadRequestException('Tell the volunteer why (a short note).');
    const req = await this.prisma.volunteerAttendanceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Request not found.');
    const claimed = await this.prisma.volunteerAttendanceRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', decidedBy: actor.email, decidedAt: now, decisionNote: note },
    });
    if (claimed.count === 0) throw new ConflictException('This request was already answered.');
    const v = withIdentity((await this.prisma.volunteer.findUnique({ where: { id: req.volunteerId }, select: { ...PERSON_SELECT, userId: true } }))!);
    const line = `Your attendance correction for ${req.station ?? 'your station'} was not approved. Reason: ${note}`;
    await logVolunteerEvent(this.prisma, req.volunteerId, line, 'ATTENDANCE', id);
    await this.notify(v.userId, 'Attendance correction not approved', line, VOLUNTEER_ATTENDANCE_HREF);
    await this.audit(actor, 'VOLUNTEER_ATTENDANCE_REQUEST_REJECTED', `${v.fullName}: ${note}`, req.volunteerId);
    return { rejected: true };
  }

  /** Staff record a volunteer's attendance with times (for example a missed shift where they were actually there). */
  async recordAttendance(dto: RecordAttendanceDto, actor: VolunteerStaffActor, now = new Date()) {
    const v = await this.prisma.volunteer.findUnique({ where: { id: dto.volunteerId }, select: { ...PERSON_SELECT, userId: true } });
    if (!v) throw new NotFoundException('Volunteer not found.');
    const { checkInAt, checkOutAt } = this.parseTimes(dto.checkInAt, dto.checkOutAt, now);
    const note = dto.note?.trim() || 'Recorded by the volunteer desk';
    const attendanceId = await this.prisma.$transaction((tx) =>
      this.applyTimes(tx, { volunteerId: v.id, shiftId: dto.shiftId ?? null, checkInAt, checkOutAt, actorEmail: actor.email, note }, now),
    );
    const p = withIdentity(v);
    const line = `The volunteer desk recorded your attendance: ${fmt(checkInAt)} to ${fmt(checkOutAt)}.`;
    await logVolunteerEvent(this.prisma, v.id, line, 'ATTENDANCE', attendanceId);
    await this.notify(v.userId, 'Attendance recorded', line, VOLUNTEER_ATTENDANCE_HREF);
    await this.audit(actor, 'VOLUNTEER_ATTENDANCE_RECORDED', `${p.fullName}: ${fmt(checkInAt)} to ${fmt(checkOutAt)}`, v.id);
    return { id: attendanceId };
  }

  // ---------------------------------------------------------------------------------------------
  // Forgotten check-outs
  // ---------------------------------------------------------------------------------------------

  /**
   * Runs on the reminder timer. A check-in still open after its shift ended gets one reminder; two hours after the
   * end it is closed at the shift end time (so the hours count) and marked "auto check-out". The volunteer can send
   * a correction request if they left at another time. A check-in without a shift gets a reminder after 12 hours.
   */
  async runCheckoutSweep(now = new Date()) {
    const open = await this.prisma.volunteerAttendance.findMany({
      where: {
        checkOutAt: null,
        OR: [{ shift: { endsAt: { lte: now } } }, { shiftId: null, checkInAt: { lte: new Date(now.getTime() - UNSCHEDULED_REMINDER_MS) } }],
      },
      include: { shift: { select: { endsAt: true } }, volunteer: { select: { userId: true } } },
      take: 1000,
    });
    let reminded = 0;
    let autoClosed = 0;
    for (const a of open) {
      const endsAt = a.shift?.endsAt ?? null;
      if (endsAt && now.getTime() >= endsAt.getTime() + AUTO_CHECKOUT_AFTER_MS) {
        const checkOutAt = endsAt > a.checkInAt ? endsAt : a.checkInAt;
        const closed = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.volunteerAttendance.updateMany({ where: { id: a.id, checkOutAt: null }, data: { checkOutAt, autoCheckedOut: true } });
          if (claimed.count) await this.refreshDuty(tx, a.volunteerId, now);
          return claimed.count > 0;
        });
        if (!closed) continue;
        autoClosed++;
        const line = `You were checked out automatically at your shift end (${fmt(checkOutAt)}) at ${a.station ?? 'your station'}. If you left at a different time, send a correction from My Attendance.`;
        await logVolunteerEvent(this.prisma, a.volunteerId, line, 'ATTENDANCE', a.id);
        await this.notify(a.volunteer.userId, 'Checked out automatically', line, VOLUNTEER_ATTENDANCE_HREF);
        continue;
      }
      if (a.checkoutReminderAt) continue;
      const claimed = await this.prisma.volunteerAttendance.updateMany({ where: { id: a.id, checkoutReminderAt: null }, data: { checkoutReminderAt: now } });
      if (!claimed.count) continue;
      reminded++;
      const line = endsAt
        ? `You are still checked in at ${a.station ?? 'your station'}; your shift ended at ${fmt(endsAt)}. Check out now. If you forget, you are checked out at the shift end time.`
        : `You have been checked in at ${a.station ?? 'your station'} since ${fmt(a.checkInAt)}. Check out when you leave.`;
      await logVolunteerEvent(this.prisma, a.volunteerId, line, 'ATTENDANCE', a.id);
      await this.notify(a.volunteer.userId, 'Remember to check out', line, VOLUNTEER_HREF.home);
    }
    return { reminded, autoClosed };
  }

  // ---------------------------------------------------------------------------------------------
  // Badge QR
  // ---------------------------------------------------------------------------------------------

  /** Checks a scanned badge: genuine or not, and if genuine who it is, their shift now and whether they are checked in. */
  async verifyBadge(code: string, now = new Date()) {
    if (!badgeSecret()) throw new ServiceUnavailableException('Badge checking is not set up (VOLUNTEER_BADGE_SECRET is missing).');
    const id = verifyBadgeCode(code);
    if (!id) return { valid: false as const, reason: 'This is not a genuine Rajgir Marathon volunteer badge (or it is an old one). Ask for a reprint.' };
    const v = await this.prisma.volunteer.findUnique({ where: { id }, select: { ...PERSON_SELECT, dutyStatus: true, assignedStation: true } });
    if (!v) return { valid: false as const, reason: 'This volunteer no longer exists.' };
    const p = withIdentity(v);
    const [{ shift, next }, open] = await Promise.all([
      this.ops.shiftForCheckIn(this.prisma, id, now),
      this.prisma.volunteerAttendance.findFirst({ where: { volunteerId: id, checkOutAt: null }, select: { id: true, checkInAt: true, station: true } }),
    ]);
    const brief = (s: typeof shift) => (s ? { id: s.id, station: s.station.name, role: s.role, startsAt: s.startsAt, endsAt: s.endsAt } : null);
    return {
      valid: true as const,
      volunteer: { id: p.id, fullName: p.fullName, phone: p.phone ?? null, role: p.assignedRole ?? null, status: p.status, dutyStatus: v.dutyStatus, avatarKey: v.user.avatarKey ?? null },
      approved: p.status === 'approved',
      shift: brief(shift),
      nextShift: brief(next),
      openAttendance: open,
    };
  }
}
