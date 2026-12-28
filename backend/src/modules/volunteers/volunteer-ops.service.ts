import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationCategory, NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, withIdentity } from '../users/users.service';
import { resolveMapsLink } from '../race-day/maps-link';
import {
  AnnounceDto,
  BulkShiftDto,
  CancelShiftDto,
  CreateShiftDto,
  ShiftTemplateDto,
  StaffAttendanceDto,
  StaffCheckInDto,
  StaffVolunteerMessageDto,
  StationDto,
  SupervisorDto,
  UpdateShiftDto,
  UpdateShiftTemplateDto,
  UpdateStationDto,
  UpdateSupervisorDto,
  UpdateVolunteerTaskDto,
  VolunteerListQueryDto,
  VolunteerMessageDto,
  VolunteerTaskDto,
} from './dto/volunteer-ops.dto';
import {
  ADMIN_VOLUNTEER_HREF,
  CHECKIN_EARLY_MS,
  CHECKIN_LATE_MS,
  DEFAULT_CHECKIN_RADIUS_M,
  LIVE_SHIFT_STATUSES,
  MAX_ANNOUNCE_RECIPIENTS,
  MAX_SHIFT_HOURS,
  SHIFT_REMINDER_MS,
  SHIFT_STATUS,
  VOLUNTEER_HREF,
  VolunteerMessageTopic,
  distanceMetres,
  logVolunteerEvent,
  shiftWindow,
} from './volunteers.rules';

export interface VolunteerStaffActor {
  id: string;
  email: string;
  role: Role | string;
}

type Tx = Prisma.TransactionClient;
type Db = PrismaService | Tx;

export const STALE = (what: string) => `This ${what} was changed by someone else after you opened it. Reload to see the latest version.`;

const SHIFT_INCLUDE = {
  station: {
    select: {
      id: true,
      name: true,
      role: true,
      sector: true,
      kmMark: true,
      mapsLink: true,
      latitude: true,
      longitude: true,
      checkInRadiusM: true,
      defaultSupervisorId: true,
      notes: true,
      isActive: true,
    },
  },
  raceCategory: { select: { id: true, distance: true, title: true, startTime: true } },
  supervisor: { select: { id: true, name: true, phone: true, email: true, sector: true } },
  shiftTemplate: { select: { id: true, name: true, shiftDate: true, startTime: true, endTime: true } },
} satisfies Prisma.VolunteerShiftInclude;
type ShiftRow = Prisma.VolunteerShiftGetPayload<{ include: typeof SHIFT_INCLUDE }>;

const raceLabel = (s: { raceCategory: { title: string } | null }) => (s.raceCategory ? s.raceCategory.title : 'all races');
const describeShift = (s: ShiftRow) => `${s.station.name} (${s.role}, ${raceLabel(s)}), ${shiftWindow(s.startsAt, s.endsAt)}`;

/** Pending first, then done, then cancelled; within each, high priority first, then the soonest due. */
const TASK_STATUS_RANK: Record<string, number> = { PENDING: 0, DONE: 1, CANCELLED: 2 };
const TASK_PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
function sortTasks<T extends { status: string; priority: string; dueAt: Date | null; createdAt: Date }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      (TASK_STATUS_RANK[a.status] ?? 9) - (TASK_STATUS_RANK[b.status] ?? 9) ||
      (TASK_PRIORITY_RANK[a.priority] ?? 9) - (TASK_PRIORITY_RANK[b.priority] ?? 9) ||
      (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** A task pointing at a volunteer, station or shift that does not exist gets a plain message, not a server error. */
function taskTargetError(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
    throw new BadRequestException('The chosen volunteer, station or shift no longer exists. Reload the page and choose again.');
  }
  throw err;
}

function parseInstant(value: string, field: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${field} is not a valid date-time.`);
  return d;
}

function sameInstant(a: Date | null | undefined, version: string | undefined): boolean {
  if (!version) return true;
  return Boolean(a) && new Date(version).getTime() === a!.getTime();
}

/**
 * Keeps the volunteer's "current deployment" columns (assigned station, role, sector, supervisor, shift times) in
 * step with their shifts: the shift happening now, else the next one, else the latest. These columns feed the badge,
 * the field checklist and which station incidents a volunteer sees, so they always come from a real shift.
 */
export async function syncPrimaryAssignment(db: Db, volunteerId: string, now = new Date()) {
  const live = await db.volunteerShift.findMany({
    where: { volunteerId, status: { in: LIVE_SHIFT_STATUSES } },
    include: { station: { select: { name: true, sector: true } } },
    orderBy: { startsAt: 'asc' },
  });
  const t = now.getTime();
  const primary =
    live.find((s) => s.startsAt.getTime() <= t && s.endsAt.getTime() >= t) ??
    live.find((s) => s.startsAt.getTime() > t) ??
    live[live.length - 1] ??
    null;
  await db.volunteer.update({
    where: { id: volunteerId },
    data: primary
      ? {
          assignedRole: primary.role,
          assignedStation: primary.station.name,
          assignedSector: primary.station.sector,
          supervisorName: primary.supervisorName,
          supervisorPhone: primary.supervisorPhone,
          shiftStart: primary.startsAt,
          shiftEnd: primary.endsAt,
        }
      : { assignedRole: null, assignedStation: null, assignedSector: null, supervisorName: null, supervisorPhone: null, shiftStart: null, shiftEnd: null },
  });
}

/**
 * Volunteer operations shared by both portals: course stations, shifts per race category (assign, confirm, decline,
 * cancel, no-show), attendance kept by the volunteer or corrected by staff, the volunteer <-> organisers thread,
 * group announcements, the race-day roster and shift reminders. Every change notifies the other side and leaves a
 * SYSTEM line in the volunteer's thread; every staff change is in the audit log.
 */
@Injectable()
export class VolunteerOpsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------------------------

  private notifyVolunteer(userId: string | null | undefined, title: string, message: string, href: string, category: NotificationCategory = 'RACE') {
    if (!userId) return Promise.resolve();
    return this.notifications?.notifyUser({ userId, category, title, message, href }).then(() => undefined) ?? Promise.resolve();
  }

  private notifyStaff(title: string, message: string, href: string, category: NotificationCategory = 'RACE') {
    return this.notifications?.notifyAdmins({ category, title, message, href }).then(() => undefined) ?? Promise.resolve();
  }

  private async audit(actor: VolunteerStaffActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: String(actor.role), action, targetType: 'VOLUNTEER', targetId, summary: summary.slice(0, 400) },
    });
  }

  private async lockVolunteer(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM volunteers WHERE id = ${id}::uuid FOR UPDATE`;
  }

  private async lockStation(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM volunteer_stations WHERE id = ${id}::uuid FOR UPDATE`;
  }

  private async volunteerWithUser(db: Db, id: string) {
    const row = await db.volunteer.findUnique({ where: { id }, include: { user: { select: IDENTITY_SELECT } } });
    if (!row) throw new NotFoundException('Volunteer not found.');
    return withIdentity(row);
  }

  private async mine(userId: string) {
    const row = await this.prisma.volunteer.findUnique({ where: { userId }, include: { user: { select: IDENTITY_SELECT } } });
    if (!row) throw new NotFoundException('You do not have a volunteer registration.');
    return withIdentity(row);
  }

  private async shiftOrThrow(db: Db, id: string): Promise<ShiftRow> {
    const shift = await db.volunteerShift.findUnique({ where: { id }, include: SHIFT_INCLUDE });
    if (!shift) throw new NotFoundException('Shift not found.');
    return shift;
  }

  /** Time, length, overlap and capacity checks for placing a volunteer on a shift. */
  private async checkPlacement(
    tx: Tx,
    input: { volunteerId: string; stationId: string; startsAt: Date; endsAt: Date; allowOverCapacity?: boolean; ignoreShiftId?: string },
    now: Date,
  ) {
    const { startsAt, endsAt } = input;
    if (endsAt.getTime() <= startsAt.getTime()) throw new BadRequestException('The shift must end after it starts.');
    if (endsAt.getTime() - startsAt.getTime() > MAX_SHIFT_HOURS * 3_600_000) {
      const maxDays = Math.round(MAX_SHIFT_HOURS / 24);
      throw new BadRequestException(`A shift/deployment can be at most ${maxDays} days long.`);
    }
    if (endsAt.getTime() <= now.getTime()) throw new BadRequestException('That shift has already ended.');
    // Block scheduling new shifts on past calendar dates (India time). Allow today & any future date.
    if (!input.ignoreShiftId) {
      const istDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      if (istDay(startsAt) < istDay(now)) {
        throw new BadRequestException('Shifts cannot be scheduled on past dates. Choose today or a future date.');
      }
    }

    const station = await tx.volunteerStation.findUnique({ where: { id: input.stationId } });
    if (!station || station.deletedAt) throw new NotFoundException('Station not found. It may have been deleted.');
    if (!station.isActive) throw new BadRequestException(`${station.name} is switched off. Switch it on in Stations first.`);

    const overlapping = { startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, status: { in: LIVE_SHIFT_STATUSES } };
    const not = input.ignoreShiftId ? { id: { not: input.ignoreShiftId } } : {};
    const clash = await tx.volunteerShift.findFirst({
      where: { volunteerId: input.volunteerId, ...overlapping, ...not },
      include: SHIFT_INCLUDE,
    });
    if (clash) throw new ConflictException(`This volunteer already has a shift at that time: ${describeShift(clash)}.`);

    await this.lockStation(tx, station.id);
    const taken = await tx.volunteerShift.count({ where: { stationId: station.id, ...overlapping, ...not } });
    if (taken >= station.capacity && !input.allowOverCapacity) {
      throw new ConflictException(
        `${station.name} is full at that time (${taken} of ${station.capacity} places). Choose "place anyway" to over-fill it.`,
      );
    }
    return station;
  }

  private async raceOrThrow(db: Db, raceCategoryId: string | null | undefined) {
    if (!raceCategoryId) return null;
    const race = await db.eventCategoryConfig.findUnique({ where: { id: raceCategoryId }, select: { id: true } });
    if (!race) throw new NotFoundException('Race category not found.');
    return race;
  }

  // ---------------------------------------------------------------------------------------------
  // Stations (staff)
  // ---------------------------------------------------------------------------------------------

  /** Stations with how many volunteers hold an upcoming or current place there, in total, per race, and per time slot. */
  async listStations(now = new Date()) {
    const [stations, counts, slotShifts, races, supervisors, shiftTemplates] = await Promise.all([
      this.prisma.volunteerStation.findMany({
        where: { deletedAt: null },
        include: {
          defaultSupervisor: { select: { id: true, name: true, phone: true } },
          raceCategory: { select: { id: true, distance: true, title: true } },
        },
        orderBy: [{ isActive: 'desc' }, { kmMark: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.volunteerShift.groupBy({
        by: ['stationId', 'raceCategoryId', 'status'],
        where: { status: { in: LIVE_SHIFT_STATUSES }, endsAt: { gt: now } },
        _count: { _all: true },
      }),
      this.prisma.volunteerShift.findMany({
        where: { status: { in: LIVE_SHIFT_STATUSES }, endsAt: { gt: now } },
        select: { stationId: true, startsAt: true, endsAt: true, shiftTemplate: { select: { name: true } } },
      }),
      this.raceOptions(),
      this.listSupervisors(),
      this.listShiftTemplates(),
    ]);
    const raceTitle = new Map(races.map((r) => [r.id, r.title]));
    const fmtTime = (d: Date) =>
      new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return {
      races,
      supervisors,
      shiftTemplates,
      stations: stations.map((s) => {
        const mine = counts.filter((c) => c.stationId === s.id);
        const byRace = new Map<string, number>();
        for (const c of mine) {
          const key = c.raceCategoryId ? (raceTitle.get(c.raceCategoryId) ?? 'Race') : 'All races';
          byRace.set(key, (byRace.get(key) ?? 0) + c._count._all);
        }
        const bySlot = new Map<string, number>();
        for (const sh of slotShifts) {
          if (sh.stationId !== s.id) continue;
          const label = sh.shiftTemplate?.name ?? `${fmtTime(sh.startsAt)}–${fmtTime(sh.endsAt)}`;
          bySlot.set(label, (bySlot.get(label) ?? 0) + 1);
        }
        return {
          ...s,
          assigned: mine.reduce((n, c) => n + c._count._all, 0),
          confirmed: mine.filter((c) => c.status === SHIFT_STATUS.CONFIRMED).reduce((n, c) => n + c._count._all, 0),
          byRace: [...byRace.entries()].map(([race, count]) => ({ race, count })),
          bySlot: [...bySlot.entries()].map(([slot, count]) => ({ slot, count })),
        };
      }),
    };
  }

  raceOptions() {
    return this.prisma.eventCategoryConfig.findMany({
      select: { id: true, distance: true, title: true, startTime: true, isActive: true },
      orderBy: { fee: 'desc' },
    });
  }

  private async resolveStationCoords(dto: { mapsLink?: string | null; latitude?: number | null; longitude?: number | null }) {
    const link = dto.mapsLink === undefined ? undefined : dto.mapsLink?.trim() || null;
    if (dto.latitude != null && dto.longitude != null) {
      return { mapsLink: link, latitude: dto.latitude, longitude: dto.longitude };
    }
    if (link) {
      const point = await resolveMapsLink(link);
      return { mapsLink: link, latitude: point.latitude, longitude: point.longitude };
    }
    if (link === null || dto.latitude === null || dto.longitude === null) {
      return { mapsLink: link, latitude: null, longitude: null };
    }
    return {};
  }

  async createStation(dto: StationDto, actor: VolunteerStaffActor) {
    try {
      await this.ensureStationNameFree(this.prisma, dto.name.trim());
      const coords = await this.resolveStationCoords(dto);
      const station = await this.prisma.volunteerStation.create({
        data: {
          name: dto.name.trim(),
          role: dto.role,
          sector: dto.sector?.trim() || null,
          kmMark: dto.kmMark ?? null,
          raceCategoryId: dto.raceCategoryId || null,
          mapsLink: coords.mapsLink ?? null,
          latitude: coords.latitude ?? null,
          longitude: coords.longitude ?? null,
          checkInRadiusM: dto.checkInRadiusM ?? DEFAULT_CHECKIN_RADIUS_M,
          capacity: dto.capacity,
          defaultSupervisorId: dto.defaultSupervisorId || null,
          notes: dto.notes?.trim() || null,
          isActive: dto.isActive ?? true,
        },
        include: {
          defaultSupervisor: { select: { id: true, name: true, phone: true } },
          raceCategory: { select: { id: true, distance: true, title: true } },
        },
      });
      await this.audit(actor, 'VOLUNTEER_STATION_CREATED', `Created station ${station.name} (${station.role}, ${station.capacity} places)`, station.id);
      return station;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A station with that name already exists.');
      throw err;
    }
  }

  async updateStation(id: string, dto: UpdateStationDto, actor: VolunteerStaffActor, now = new Date()) {
    const coords = await this.resolveStationCoords(dto);
    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockStation(tx, id);
      const station = await tx.volunteerStation.findUnique({ where: { id } });
      if (!station || station.deletedAt) throw new NotFoundException('Station not found.');
      if (!sameInstant(station.updatedAt, dto.version)) throw new ConflictException(STALE('station'));
      if (dto.name !== undefined && dto.name.trim().toLowerCase() !== station.name.toLowerCase()) {
        await this.ensureStationNameFree(tx, dto.name.trim(), id);
      }
      // Switching a station off only stops new shifts there; shifts already given keep going.
      const data: Prisma.VolunteerStationUncheckedUpdateInput = {};
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.role !== undefined) data.role = dto.role;
      if (dto.sector !== undefined) data.sector = dto.sector.trim() || null;
      if (dto.kmMark !== undefined) data.kmMark = dto.kmMark;
      if (dto.raceCategoryId !== undefined) data.raceCategoryId = dto.raceCategoryId || null;
      if (coords.mapsLink !== undefined) data.mapsLink = coords.mapsLink;
      if (coords.latitude !== undefined) data.latitude = coords.latitude;
      if (coords.longitude !== undefined) data.longitude = coords.longitude;
      if (dto.checkInRadiusM !== undefined) data.checkInRadiusM = dto.checkInRadiusM;
      if (dto.capacity !== undefined) data.capacity = dto.capacity;
      if (dto.defaultSupervisorId !== undefined) data.defaultSupervisorId = dto.defaultSupervisorId || null;
      if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;
      if (dto.isActive !== undefined) data.isActive = dto.isActive;
      const updated = await tx.volunteerStation.update({
        where: { id },
        data,
        include: {
          defaultSupervisor: { select: { id: true, name: true, phone: true } },
          raceCategory: { select: { id: true, distance: true, title: true } },
        },
      });

      // A new name or sector reaches every volunteer posted here.
      const renamed = updated.name !== station.name || updated.sector !== station.sector;
      const affected = renamed
        ? await tx.volunteerShift.findMany({ where: { stationId: id, status: { in: LIVE_SHIFT_STATUSES } }, select: { volunteerId: true, volunteer: { select: { userId: true } } }, distinct: ['volunteerId'] })
        : [];
      for (const a of affected) await syncPrimaryAssignment(tx, a.volunteerId, now);
      return { station, updated, affected, renamed };
    }).catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A station with that name already exists.');
      throw err;
    });

    const { station, updated, affected, renamed } = result;
    await this.audit(actor, 'VOLUNTEER_STATION_UPDATED', `Updated station ${station.name}${renamed ? ` (now ${updated.name}${updated.sector ? `, sector ${updated.sector}` : ''})` : ''}`, id);
    if (renamed) {
      for (const a of affected) {
        await logVolunteerEvent(this.prisma, a.volunteerId, `Your station ${station.name} is now called ${updated.name}${updated.sector ? ` (sector ${updated.sector})` : ''}.`, 'SHIFT');
        await this.notifyVolunteer(a.volunteer.userId, 'Your station was renamed', `${station.name} is now ${updated.name}.`, VOLUNTEER_HREF.shifts);
      }
    }
    return updated;
  }

  /**
   * Deleting a station never fails and never loses history. The station leaves every list and dropdown; its
   * upcoming shifts are cancelled (each volunteer is told why); shifts already under way finish normally; past
   * shifts, hours and certificates keep the station's name. The name can be used again for a new station.
   */
  async deleteStation(id: string, actor: VolunteerStaffActor, now = new Date()) {
    const station = await this.prisma.volunteerStation.findUnique({ where: { id } });
    if (!station || station.deletedAt) throw new NotFoundException('Station not found.');
    const reason = `Station ${station.name} was removed by the organisers.`;
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await this.lockStation(tx, id);
      const upcoming = await tx.volunteerShift.findMany({
        where: { stationId: id, status: { in: LIVE_SHIFT_STATUSES }, startsAt: { gt: now } },
        include: { ...SHIFT_INCLUDE, volunteer: { select: { userId: true } } },
      });
      if (upcoming.length) {
        await tx.volunteerShift.updateMany({
          where: { id: { in: upcoming.map((s) => s.id) } },
          data: { status: SHIFT_STATUS.CANCELLED, statusReason: reason, respondedAt: now },
        });
      }
      await tx.volunteerStation.update({ where: { id }, data: { deletedAt: now, isActive: false } });
      for (const volunteerId of new Set(upcoming.map((s) => s.volunteerId))) await syncPrimaryAssignment(tx, volunteerId, now);
      return upcoming;
    });
    for (const shift of cancelled) {
      const line = `Shift cancelled: ${describeShift(shift)}. ${reason}`;
      await logVolunteerEvent(this.prisma, shift.volunteerId, line, 'SHIFT', shift.id);
      await this.notifyVolunteer(shift.volunteer.userId, 'A shift was cancelled', line, VOLUNTEER_HREF.shifts);
    }
    await this.audit(
      actor,
      'VOLUNTEER_STATION_DELETED',
      `Deleted station ${station.name}${cancelled.length ? ` (${cancelled.length} upcoming shift(s) cancelled)` : ''}; past shifts and hours kept`,
      id,
    );
    return { deleted: true, cancelledShifts: cancelled.length };
  }

  /** Station names are unique among stations that are not deleted (any letter case). */
  private async ensureStationNameFree(db: Db, name: string, exceptId?: string) {
    const clash = await db.volunteerStation.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new ConflictException('A station with that name already exists.');
  }

  // ---------------------------------------------------------------------------------------------
  // Shifts (staff)
  // ---------------------------------------------------------------------------------------------

  async createShift(volunteerId: string, dto: CreateShiftDto, actor: VolunteerStaffActor, now = new Date()) {
    const startsAt = parseInstant(dto.startsAt, 'startsAt');
    const endsAt = parseInstant(dto.endsAt, 'endsAt');
    const shift = await this.prisma.$transaction(async (tx) => {
      await this.lockVolunteer(tx, volunteerId);
      const volunteer = await tx.volunteer.findUnique({ where: { id: volunteerId }, select: { id: true, status: true } });
      if (!volunteer) throw new NotFoundException('Volunteer not found.');
      if (volunteer.status !== 'approved') throw new ForbiddenException('Approve this volunteer before giving them a shift.');
      await this.raceOrThrow(tx, dto.raceCategoryId);
      const station = await this.checkPlacement(tx, { volunteerId, stationId: dto.stationId, startsAt, endsAt, allowOverCapacity: dto.allowOverCapacity }, now);
      let supervisorId: string | null = dto.supervisorId || station.defaultSupervisorId || null;
      let supervisorName = dto.supervisorName?.trim() || null;
      let supervisorPhone = dto.supervisorPhone?.trim() || null;
      if (supervisorId && !supervisorName) {
        const sup = await tx.volunteerSupervisor.findUnique({ where: { id: supervisorId }, select: { id: true, name: true, phone: true } });
        if (sup) {
          supervisorId = sup.id;
          supervisorName = sup.name;
          supervisorPhone = sup.phone;
        } else {
          supervisorId = null;
        }
      }
      const created = await tx.volunteerShift.create({
        data: {
          volunteerId,
          stationId: station.id,
          raceCategoryId: dto.raceCategoryId === undefined ? station.raceCategoryId : dto.raceCategoryId || null,
          shiftTemplateId: dto.shiftTemplateId || null,
          supervisorId,
          role: dto.role ?? station.role,
          startsAt,
          endsAt,
          supervisorName,
          supervisorPhone,
          instructions: dto.instructions?.trim() || null,
          createdBy: actor.email,
        },
        include: SHIFT_INCLUDE,
      });
      await syncPrimaryAssignment(tx, volunteerId, now);
      return created;
    });
    const v = await this.volunteerWithUser(this.prisma, volunteerId);
    await logVolunteerEvent(this.prisma, volunteerId, `New shift: ${describeShift(shift)}. Please confirm or decline it.`, 'SHIFT', shift.id);
    await this.notifyVolunteer(v.userId, 'New volunteer shift - please confirm', `${describeShift(shift)}.`, VOLUNTEER_HREF.shifts);
    await this.audit(actor, 'VOLUNTEER_SHIFT_CREATED', `Gave ${v.fullName} a shift: ${describeShift(shift)}`, volunteerId);
    return shift;
  }

  /** The same shift for several volunteers; each is placed on its own so one clash does not block the rest. */
  async bulkCreateShifts(dto: BulkShiftDto, actor: VolunteerStaffActor, now = new Date()) {
    const { volunteerIds, ...shift } = dto;
    const results: { volunteerId: string; ok: boolean; error?: string; shiftId?: string }[] = [];
    for (const volunteerId of [...new Set(volunteerIds)]) {
      try {
        const created = await this.createShift(volunteerId, shift as CreateShiftDto, actor, now);
        results.push({ volunteerId, ok: true, shiftId: created.id });
      } catch (err) {
        results.push({ volunteerId, ok: false, error: (err as Error).message });
      }
    }
    return { placed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  }

  async updateShift(shiftId: string, dto: UpdateShiftDto, actor: VolunteerStaffActor, now = new Date()) {
    const before = await this.shiftOrThrow(this.prisma, shiftId);
    const { updated, material } = await this.prisma.$transaction(async (tx) => {
      await this.lockVolunteer(tx, before.volunteerId);
      const shift = await this.shiftOrThrow(tx, shiftId);
      if (!sameInstant(shift.updatedAt, dto.version)) throw new ConflictException(STALE('shift'));
      if (![...LIVE_SHIFT_STATUSES, SHIFT_STATUS.DECLINED].includes(shift.status)) {
        throw new BadRequestException(`A ${shift.status.toLowerCase().replace('_', '-')} shift cannot be changed. Create a new one.`);
      }
      const volunteer = await tx.volunteer.findUnique({ where: { id: shift.volunteerId }, select: { status: true } });
      if (volunteer?.status !== 'approved') throw new ForbiddenException('This volunteer is no longer approved.');

      const startsAt = dto.startsAt !== undefined ? parseInstant(dto.startsAt, 'startsAt') : shift.startsAt;
      const endsAt = dto.endsAt !== undefined ? parseInstant(dto.endsAt, 'endsAt') : shift.endsAt;
      const stationId = dto.stationId ?? shift.stationId;
      const raceCategoryId = dto.raceCategoryId !== undefined ? dto.raceCategoryId || null : shift.raceCategoryId;
      const role = dto.role ?? (dto.stationId && dto.stationId !== shift.stationId ? undefined : shift.role);
      const material =
        startsAt.getTime() !== shift.startsAt.getTime() ||
        endsAt.getTime() !== shift.endsAt.getTime() ||
        stationId !== shift.stationId ||
        raceCategoryId !== shift.raceCategoryId ||
        (role !== undefined && role !== shift.role) ||
        shift.status === SHIFT_STATUS.DECLINED;
      let stationRole = shift.role;
      if (material) {
        const open = await tx.volunteerAttendance.count({ where: { shiftId, checkOutAt: null } });
        if (open) throw new ConflictException('The volunteer is checked in to this shift. Check them out before moving it.');
        await this.raceOrThrow(tx, raceCategoryId);
        const station = await this.checkPlacement(tx, { volunteerId: shift.volunteerId, stationId, startsAt, endsAt, allowOverCapacity: dto.allowOverCapacity, ignoreShiftId: shiftId }, now);
        stationRole = station.role;
      }
      const data: Prisma.VolunteerShiftUncheckedUpdateInput = {
        stationId,
        raceCategoryId,
        role: role ?? stationRole,
        startsAt,
        endsAt,
      };
      if (dto.supervisorId !== undefined) {
        data.supervisorId = dto.supervisorId || null;
        if (dto.supervisorId) {
          const sup = await tx.volunteerSupervisor.findUnique({ where: { id: dto.supervisorId }, select: { name: true, phone: true } });
          if (sup) {
            data.supervisorName = sup.name;
            data.supervisorPhone = sup.phone;
          }
        }
      }
      if (dto.shiftTemplateId !== undefined) data.shiftTemplateId = dto.shiftTemplateId || null;
      if (dto.supervisorName !== undefined) data.supervisorName = dto.supervisorName.trim() || null;
      if (dto.supervisorPhone !== undefined) data.supervisorPhone = dto.supervisorPhone.trim() || null;
      if (dto.instructions !== undefined) data.instructions = dto.instructions.trim() || null;
      if (material) Object.assign(data, { status: SHIFT_STATUS.ASSIGNED, statusReason: null, respondedAt: null, reminderSentAt: null });
      const claimed = await tx.volunteerShift.updateMany({ where: { id: shiftId, updatedAt: shift.updatedAt }, data });
      if (claimed.count === 0) throw new ConflictException(STALE('shift'));
      await syncPrimaryAssignment(tx, shift.volunteerId, now);
      return { updated: await this.shiftOrThrow(tx, shiftId), material };
    });
    const v = await this.volunteerWithUser(this.prisma, before.volunteerId);
    const line = material
      ? `Your shift changed: ${describeShift(updated)} (was ${describeShift(before)}). Please confirm it again.`
      : `Your shift details were updated: ${describeShift(updated)}${updated.supervisorName ? `. Supervisor ${updated.supervisorName}${updated.supervisorPhone ? ` (${updated.supervisorPhone})` : ''}` : ''}.`;
    await logVolunteerEvent(this.prisma, before.volunteerId, line, 'SHIFT', shiftId);
    await this.notifyVolunteer(v.userId, material ? 'Your shift changed - please confirm' : 'Shift details updated', line, VOLUNTEER_HREF.shifts);
    await this.audit(actor, 'VOLUNTEER_SHIFT_UPDATED', `Updated ${v.fullName}'s shift: ${describeShift(updated)}`, before.volunteerId);
    return updated;
  }

  async cancelShift(shiftId: string, dto: CancelShiftDto, actor: VolunteerStaffActor, now = new Date()) {
    const shift = await this.shiftOrThrow(this.prisma, shiftId);
    if (!sameInstant(shift.updatedAt, dto.version)) throw new ConflictException(STALE('shift'));
    if (![...LIVE_SHIFT_STATUSES, SHIFT_STATUS.DECLINED].includes(shift.status)) throw new BadRequestException('This shift is already closed.');
    const reason = dto.reason.trim();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerShift.updateMany({
        where: { id: shiftId, updatedAt: shift.updatedAt },
        data: { status: SHIFT_STATUS.CANCELLED, statusReason: reason, respondedAt: now },
      });
      if (claimed.count === 0) throw new ConflictException(STALE('shift'));
      // A volunteer still checked in to it is checked out now; the hours they did are kept.
      await this.closeOpenCheckIns(tx, shift.volunteerId, shiftId, actor.email, now);
      await syncPrimaryAssignment(tx, shift.volunteerId, now);
    });
    const v = await this.volunteerWithUser(this.prisma, shift.volunteerId);
    const line = `Shift cancelled by the organisers: ${describeShift(shift)}. Reason: ${reason}`;
    await logVolunteerEvent(this.prisma, shift.volunteerId, line, 'SHIFT', shiftId);
    await this.notifyVolunteer(v.userId, 'A shift was cancelled', line, VOLUNTEER_HREF.shifts);
    await this.audit(actor, 'VOLUNTEER_SHIFT_CANCELLED', `Cancelled ${v.fullName}'s shift ${describeShift(shift)}: ${reason}`, shift.volunteerId);
    return { cancelled: true };
  }

  /**
   * Removes a shift for good, at any time. A check-in still open on it is closed now; check-ins already made stay
   * in the attendance history (with the station name), so hours and certificates are not lost. The volunteer is
   * told when the shift had not happened yet.
   */
  async deleteShift(shiftId: string, actor: VolunteerStaffActor, now = new Date()) {
    const shift = await this.shiftOrThrow(this.prisma, shiftId);
    await this.prisma.$transaction(async (tx) => {
      await this.lockVolunteer(tx, shift.volunteerId);
      await this.closeOpenCheckIns(tx, shift.volunteerId, shiftId, actor.email, now);
      await tx.volunteerShift.delete({ where: { id: shiftId } });
      await syncPrimaryAssignment(tx, shift.volunteerId, now);
    });
    const v = await this.volunteerWithUser(this.prisma, shift.volunteerId);
    if (shift.startsAt > now && LIVE_SHIFT_STATUSES.includes(shift.status)) {
      const line = `Shift removed by the organisers: ${describeShift(shift)}.`;
      await logVolunteerEvent(this.prisma, shift.volunteerId, line, 'SHIFT');
      await this.notifyVolunteer(v.userId, 'A shift was removed', line, VOLUNTEER_HREF.shifts);
    }
    await this.audit(actor, 'VOLUNTEER_SHIFT_DELETED', `Deleted ${v.fullName}'s shift ${describeShift(shift)}`, shift.volunteerId);
    return { deleted: true };
  }

  /** Closes the volunteer's open check-in on a shift (cancelled or deleted) at `now`, so no hours are lost. */
  private async closeOpenCheckIns(tx: Tx, volunteerId: string, shiftId: string, actorEmail: string, now: Date) {
    const closed = await tx.volunteerAttendance.updateMany({ where: { shiftId, checkOutAt: null }, data: { checkOutAt: now, recordedBy: actorEmail } });
    if (closed.count) await tx.volunteer.update({ where: { id: volunteerId }, data: { dutyStatus: 'OFF_DUTY', dutyStatusAt: now } });
  }

  async markNoShow(shiftId: string, version: string | undefined, actor: VolunteerStaffActor, now = new Date()) {
    const shift = await this.shiftOrThrow(this.prisma, shiftId);
    if (!sameInstant(shift.updatedAt, version)) throw new ConflictException(STALE('shift'));
    if (!LIVE_SHIFT_STATUSES.includes(shift.status)) throw new BadRequestException('Only an assigned or confirmed shift can be marked as a no-show.');
    if (shift.startsAt.getTime() > now.getTime()) throw new BadRequestException('This shift has not started yet.');
    const attended = await this.prisma.volunteerAttendance.count({ where: { shiftId } });
    if (attended) throw new ConflictException('The volunteer checked in to this shift, so it is not a no-show.');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerShift.updateMany({
        where: { id: shiftId, updatedAt: shift.updatedAt },
        data: { status: SHIFT_STATUS.NO_SHOW, respondedAt: now },
      });
      if (claimed.count === 0) throw new ConflictException(STALE('shift'));
      await syncPrimaryAssignment(tx, shift.volunteerId, now);
    });
    const v = await this.volunteerWithUser(this.prisma, shift.volunteerId);
    const line = `Marked as not arrived for ${describeShift(shift)}. If you were there, reply here and the volunteer desk will correct it.`;
    await logVolunteerEvent(this.prisma, shift.volunteerId, line, 'ATTENDANCE', shiftId);
    await this.notifyVolunteer(v.userId, 'Marked as not arrived', line, VOLUNTEER_HREF.messages);
    await this.audit(actor, 'VOLUNTEER_SHIFT_NO_SHOW', `Marked ${v.fullName} as no-show for ${describeShift(shift)}`, shift.volunteerId);
    return { noShow: true };
  }

  // ---------------------------------------------------------------------------------------------
  // Shifts (volunteer)
  // ---------------------------------------------------------------------------------------------

  async confirmShift(userId: string, shiftId: string, now = new Date()) {
    const v = await this.mine(userId);
    const shift = await this.shiftOrThrow(this.prisma, shiftId);
    if (shift.volunteerId !== v.id) throw new NotFoundException('Shift not found.');
    if (v.status !== 'approved') throw new ForbiddenException('Your volunteer application is not approved.');
    if (shift.status === SHIFT_STATUS.CONFIRMED) return shift;
    if (shift.status !== SHIFT_STATUS.ASSIGNED) throw new BadRequestException('This shift is no longer open to confirm.');
    if (shift.endsAt.getTime() <= now.getTime()) throw new BadRequestException('This shift has already ended.');
    const claimed = await this.prisma.volunteerShift.updateMany({
      where: { id: shiftId, status: SHIFT_STATUS.ASSIGNED },
      data: { status: SHIFT_STATUS.CONFIRMED, respondedAt: now },
    });
    if (claimed.count === 0) throw new ConflictException('This shift was changed by the organisers. Reload to see it.');
    await logVolunteerEvent(this.prisma, v.id, `${v.fullName} confirmed ${describeShift(shift)}.`, 'SHIFT', shiftId);
    return this.shiftOrThrow(this.prisma, shiftId);
  }

  async declineShift(userId: string, shiftId: string, reason: string, now = new Date()) {
    const v = await this.mine(userId);
    const shift = await this.shiftOrThrow(this.prisma, shiftId);
    if (shift.volunteerId !== v.id) throw new NotFoundException('Shift not found.');
    if (!LIVE_SHIFT_STATUSES.includes(shift.status)) throw new BadRequestException('This shift is no longer open.');
    if (shift.endsAt.getTime() <= now.getTime()) {
      throw new BadRequestException('This shift has already ended. Submit an attendance correction if needed.');
    }
    const checkedIn = await this.prisma.volunteerAttendance.count({ where: { shiftId } });
    if (checkedIn > 0) {
      throw new BadRequestException('You already checked in to this shift. Check out instead, or message the volunteer desk.');
    }
    const started = shift.startsAt.getTime() <= now.getTime();
    const text = reason.trim();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerShift.updateMany({
        where: { id: shiftId, status: { in: LIVE_SHIFT_STATUSES } },
        data: { status: SHIFT_STATUS.DECLINED, statusReason: text, respondedAt: now },
      });
      if (claimed.count === 0) throw new ConflictException('This shift was changed by the organisers. Reload to see it.');
      await syncPrimaryAssignment(tx, v.id, now);
    });
    const verb = started ? 'withdrew from' : 'declined';
    await logVolunteerEvent(this.prisma, v.id, `${v.fullName} ${verb} ${describeShift(shift)}. Reason: ${text}`, 'SHIFT', shiftId);
    await this.notifyStaff(started ? 'Volunteer withdrew from a shift' : 'Volunteer declined a shift', `${v.fullName} ${verb} ${describeShift(shift)}: ${text}`, ADMIN_VOLUNTEER_HREF(v.id));
    return { declined: true };
  }

  // ---------------------------------------------------------------------------------------------
  // Check-in (volunteer and staff)
  // ---------------------------------------------------------------------------------------------

  /** The live shift a check-in now belongs to: one whose window (2 h before to 1 h after) holds the time. */
  async shiftForCheckIn(db: Db, volunteerId: string, now: Date, anyUpcoming = false) {
    const live = await db.volunteerShift.findMany({
      where: { volunteerId, status: { in: [...LIVE_SHIFT_STATUSES, SHIFT_STATUS.NO_SHOW] } },
      include: SHIFT_INCLUDE,
      orderBy: { startsAt: 'asc' },
    });
    const t = now.getTime();
    const inWindow = live.find((s) => s.startsAt.getTime() - CHECKIN_EARLY_MS <= t && t <= s.endsAt.getTime() + CHECKIN_LATE_MS);
    if (inWindow) return { shift: inWindow, next: null };
    const next = live.find((s) => s.startsAt.getTime() > t && s.status !== SHIFT_STATUS.NO_SHOW) ?? null;
    return { shift: anyUpcoming ? next : null, next };
  }

  /**
   * Opens an attendance record for a shift. Used by the volunteer (from their phone) and by staff (on their behalf).
   * The volunteer row is locked so a double tap cannot open two check-ins.
   */
  async openAttendance(
    tx: Tx,
    volunteer: { id: string; assignedStation: string | null },
    input: {
      shift: ShiftRow | null;
      latitude?: number | null;
      longitude?: number | null;
      accuracyM?: number | null;
      method?: 'GPS' | 'MANUAL';
      recordedBy?: string | null;
      note?: string | null;
    },
    now: Date,
  ) {
    await this.lockVolunteer(tx, volunteer.id);
    const open = await tx.volunteerAttendance.findFirst({ where: { volunteerId: volunteer.id, checkOutAt: null } });
    if (open) throw new ConflictException('Already checked in.');
    const { shift } = input;
    let distanceM: number | null = null;
    if (shift && input.latitude != null && input.longitude != null && shift.station.latitude != null && shift.station.longitude != null) {
      distanceM = distanceMetres({ lat: input.latitude, lng: input.longitude }, { lat: shift.station.latitude, lng: shift.station.longitude });
    }
    const attendance = await tx.volunteerAttendance.create({
      data: {
        volunteerId: volunteer.id,
        checkInAt: now,
        station: shift?.station.name ?? volunteer.assignedStation,
        shiftId: shift?.id ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        distanceM,
        accuracyM: input.accuracyM ?? null,
        method: input.method ?? (input.recordedBy ? 'MANUAL' : 'GPS'),
        recordedBy: input.recordedBy ?? null,
        note: input.note?.trim() || null,
      },
    });
    if (shift && shift.status !== SHIFT_STATUS.CONFIRMED) {
      // Turning up confirms the shift; staff checking in someone marked "not arrived" corrects it.
      await tx.volunteerShift.update({ where: { id: shift.id }, data: { status: SHIFT_STATUS.CONFIRMED, respondedAt: shift.respondedAt ?? now } });
    }
    await tx.volunteer.update({ where: { id: volunteer.id }, data: { dutyStatus: 'ON_DUTY', dutyStatusAt: now } });
    await syncPrimaryAssignment(tx, volunteer.id, now);
    return attendance;
  }

  async staffCheckIn(volunteerId: string, dto: StaffCheckInDto, actor: VolunteerStaffActor, now = new Date()) {
    const v = await this.volunteerWithUser(this.prisma, volunteerId);
    if (v.status !== 'approved') throw new ForbiddenException('Only approved volunteers can be checked in.');
    let shift: ShiftRow | null = null;
    if (dto.shiftId) {
      shift = await this.shiftOrThrow(this.prisma, dto.shiftId);
      if (shift.volunteerId !== volunteerId) throw new NotFoundException('Shift not found.');
      if (![...LIVE_SHIFT_STATUSES, SHIFT_STATUS.NO_SHOW].includes(shift.status)) throw new BadRequestException('That shift is closed.');
    } else {
      shift = (await this.shiftForCheckIn(this.prisma, volunteerId, now)).shift;
    }
    const attendance = await this.prisma.$transaction((tx) =>
      this.openAttendance(tx, v, { shift, method: 'MANUAL', recordedBy: actor.email, note: dto.note }, now),
    );
    const where = shift ? describeShift(shift) : (v.assignedStation ?? 'no shift');
    await logVolunteerEvent(this.prisma, volunteerId, `Checked in by the volunteer desk (${where}).`, 'ATTENDANCE', attendance.id);
    await this.notifyVolunteer(v.userId, 'Checked in by the volunteer desk', `You were checked in for ${where}.`, VOLUNTEER_HREF.shifts);
    await this.audit(actor, 'VOLUNTEER_CHECKED_IN', `Checked in ${v.fullName} (${where})`, volunteerId);
    return attendance;
  }

  async staffCheckOut(attendanceId: string, actor: VolunteerStaffActor, now = new Date()) {
    const record = await this.prisma.volunteerAttendance.findUnique({ where: { id: attendanceId } });
    if (!record) throw new NotFoundException('Check-in not found.');
    if (record.checkOutAt) throw new ConflictException('Already checked out.');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerAttendance.updateMany({ where: { id: attendanceId, checkOutAt: null }, data: { checkOutAt: now, recordedBy: actor.email } });
      if (claimed.count === 0) throw new ConflictException('Already checked out.');
      await tx.volunteer.update({ where: { id: record.volunteerId }, data: { dutyStatus: 'OFF_DUTY', dutyStatusAt: now } });
    });
    const v = await this.volunteerWithUser(this.prisma, record.volunteerId);
    const hours = ((now.getTime() - record.checkInAt.getTime()) / 3_600_000).toFixed(1);
    await logVolunteerEvent(this.prisma, record.volunteerId, `Checked out by the volunteer desk after ${hours} h.`, 'ATTENDANCE', attendanceId);
    await this.notifyVolunteer(v.userId, 'Checked out by the volunteer desk', `Your check-in at ${record.station ?? 'your station'} was closed (${hours} h).`, VOLUNTEER_HREF.shifts);
    await this.audit(actor, 'VOLUNTEER_CHECKED_OUT', `Checked out ${v.fullName} after ${hours} h`, record.volunteerId);
    return { checkedOut: true };
  }

  /** Staff correct the times of a check-in (forgotten check-out, wrong time). The volunteer is told what changed. */
  async correctAttendance(attendanceId: string, dto: StaffAttendanceDto, actor: VolunteerStaffActor, now = new Date()) {
    const record = await this.prisma.volunteerAttendance.findUnique({ where: { id: attendanceId } });
    if (!record) throw new NotFoundException('Check-in not found.');
    if (!sameInstant(record.updatedAt, dto.version)) throw new ConflictException(STALE('check-in'));
    const checkInAt = dto.checkInAt ? parseInstant(dto.checkInAt, 'checkInAt') : record.checkInAt;
    const checkOutAt = dto.checkOutAt === undefined ? record.checkOutAt : dto.checkOutAt === '' ? null : parseInstant(dto.checkOutAt, 'checkOutAt');
    const soon = now.getTime() + 5 * 60_000;
    if (checkInAt.getTime() > soon || (checkOutAt && checkOutAt.getTime() > soon)) throw new BadRequestException('Times cannot be in the future.');
    if (checkOutAt && checkOutAt.getTime() <= checkInAt.getTime()) throw new BadRequestException('Check-out must be after check-in.');
    if (checkOutAt && checkOutAt.getTime() - checkInAt.getTime() > 24 * 3_600_000) throw new BadRequestException('One check-in cannot last more than 24 hours.');

    await this.prisma.$transaction(async (tx) => {
      await this.lockVolunteer(tx, record.volunteerId);
      if (!checkOutAt && record.checkOutAt) {
        const otherOpen = await tx.volunteerAttendance.count({ where: { volunteerId: record.volunteerId, checkOutAt: null, id: { not: attendanceId } } });
        if (otherOpen) throw new ConflictException('The volunteer already has another open check-in.');
      }
      const claimed = await tx.volunteerAttendance.updateMany({
        where: { id: attendanceId, updatedAt: record.updatedAt },
        data: { checkInAt, checkOutAt, recordedBy: actor.email, ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}) },
      });
      if (claimed.count === 0) throw new ConflictException(STALE('check-in'));
      const stillOpen = await tx.volunteerAttendance.count({ where: { volunteerId: record.volunteerId, checkOutAt: null } });
      await tx.volunteer.update({ where: { id: record.volunteerId }, data: { dutyStatus: stillOpen ? 'ON_DUTY' : 'OFF_DUTY', dutyStatusAt: now } });
    });
    const v = await this.volunteerWithUser(this.prisma, record.volunteerId);
    const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) : 'still on site');
    const line = `The volunteer desk corrected a check-in: ${fmt(checkInAt)} to ${fmt(checkOutAt)} (was ${fmt(record.checkInAt)} to ${fmt(record.checkOutAt)}).`;
    await logVolunteerEvent(this.prisma, record.volunteerId, line, 'ATTENDANCE', attendanceId);
    await this.notifyVolunteer(v.userId, 'Your hours were corrected', line, VOLUNTEER_HREF.messages);
    await this.audit(actor, 'VOLUNTEER_ATTENDANCE_CORRECTED', `${v.fullName}: ${line}`, record.volunteerId);
    return this.prisma.volunteerAttendance.findUnique({ where: { id: attendanceId } });
  }

  // ---------------------------------------------------------------------------------------------
  // Messages
  // ---------------------------------------------------------------------------------------------

  private async unreadForVolunteer(v: { id: string; volunteerLastReadAt: Date | null }) {
    return this.prisma.volunteerMessage.count({
      where: { volunteerId: v.id, internal: false, authorRole: { not: 'VOLUNTEER' }, ...(v.volunteerLastReadAt ? { createdAt: { gt: v.volunteerLastReadAt } } : {}) },
    });
  }

  async volunteerUnread(userId: string) {
    const v = await this.prisma.volunteer.findUnique({ where: { userId }, select: { id: true, volunteerLastReadAt: true } });
    return v ? this.unreadForVolunteer(v) : 0;
  }

  /** The volunteer's thread (staff-only notes never included). Opening it marks it read. */
  async volunteerThread(userId: string, now = new Date()) {
    const v = await this.mine(userId);
    const messages = await this.prisma.volunteerMessage.findMany({
      where: { volunteerId: v.id, internal: false },
      orderBy: { createdAt: 'asc' },
      take: 300,
    });
    await this.prisma.volunteer.update({ where: { id: v.id }, data: { volunteerLastReadAt: now } });
    return { volunteerId: v.id, status: v.status, messages: messages.map(({ internal: _internal, authorId: _authorId, ...m }) => m) };
  }

  async volunteerPostMessage(userId: string, dto: VolunteerMessageDto, now = new Date()) {
    const v = await this.mine(userId);
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Write a message first.');
    const message = await this.prisma.volunteerMessage.create({
      data: { volunteerId: v.id, authorId: userId, authorRole: 'VOLUNTEER', authorName: v.fullName, body, topic: dto.topic ?? 'GENERAL', refId: dto.refId ?? null, createdAt: now },
    });
    await this.prisma.volunteer.update({ where: { id: v.id }, data: { volunteerLastReadAt: now } });
    await this.notifyStaff(`Message from volunteer ${v.fullName}`, body.slice(0, 160), ADMIN_VOLUNTEER_HREF(v.id), 'CHAT');
    const { internal: _internal, authorId: _authorId, ...rest } = message;
    return rest;
  }

  async staffPostMessage(volunteerId: string, dto: StaffVolunteerMessageDto, actor: VolunteerStaffActor, now = new Date()) {
    const v = await this.volunteerWithUser(this.prisma, volunteerId);
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Write a message first.');
    const internal = Boolean(dto.internal);
    const message = await this.prisma.volunteerMessage.create({
      data: { volunteerId, authorId: actor.id, authorRole: 'STAFF', authorName: 'Volunteer desk', body, topic: dto.topic ?? 'GENERAL', refId: dto.refId ?? null, internal, createdAt: now },
    });
    await this.prisma.volunteer.update({ where: { id: volunteerId }, data: { staffLastReadAt: now } });
    if (!internal) await this.notifyVolunteer(v.userId, 'Message from the volunteer desk', body.slice(0, 160), VOLUNTEER_HREF.messages, 'CHAT');
    await this.audit(actor, internal ? 'VOLUNTEER_NOTE_ADDED' : 'VOLUNTEER_MESSAGE_SENT', `${internal ? 'Staff note on' : 'Message to'} ${v.fullName}: ${body}`, volunteerId);
    return message;
  }

  /** A message to a group of approved volunteers (all, or by station / race / role of their live shifts). */
  async announce(dto: AnnounceDto, actor: VolunteerStaffActor, now = new Date()) {
    const shiftFilter: Prisma.VolunteerShiftWhereInput = {
      status: { in: LIVE_SHIFT_STATUSES },
      endsAt: { gt: now },
      ...(dto.stationId ? { stationId: dto.stationId } : {}),
      ...(dto.raceCategoryId ? { raceCategoryId: dto.raceCategoryId } : {}),
      ...(dto.role ? { role: dto.role } : {}),
    };
    const filtered = Boolean(dto.stationId || dto.raceCategoryId || dto.role);
    const recipients = await this.prisma.volunteer.findMany({
      where: { status: 'approved', ...(filtered ? { shifts: { some: shiftFilter } } : {}) },
      select: { id: true, userId: true },
      take: MAX_ANNOUNCE_RECIPIENTS,
    });
    if (!recipients.length) throw new BadRequestException('No approved volunteer matches that group.');
    const title = dto.title.trim();
    const body = dto.body.trim();
    const [station, race] = await Promise.all([
      dto.stationId ? this.prisma.volunteerStation.findUnique({ where: { id: dto.stationId }, select: { name: true } }) : null,
      dto.raceCategoryId ? this.prisma.eventCategoryConfig.findUnique({ where: { id: dto.raceCategoryId }, select: { title: true } }) : null,
    ]);
    const audience = [station?.name, race?.title, dto.role].filter(Boolean).join(', ') || 'all approved volunteers';
    await this.prisma.$transaction([
      this.prisma.volunteerMessage.createMany({
        data: recipients.map((r) => ({ volunteerId: r.id, authorId: actor.id, authorRole: 'STAFF', authorName: 'Volunteer desk', body: `${title}\n\n${body}`.slice(0, 2000), topic: 'ANNOUNCEMENT', createdAt: now })),
      }),
      this.prisma.notification.createMany({
        data: recipients.map((r) => ({ userId: r.userId, category: 'RACE', title: title.slice(0, 180), message: body.slice(0, 500), href: VOLUNTEER_HREF.messages, isAdminFeed: false })),
      }),
    ]);
    await this.audit(actor, 'VOLUNTEER_ANNOUNCEMENT', `Announcement "${title}" to ${recipients.length} volunteer(s) (${audience})`, 'announcement');
    return { sent: recipients.length, audience };
  }

  // ---------------------------------------------------------------------------------------------
  // Staff views
  // ---------------------------------------------------------------------------------------------

  /** Volunteer list for the admin console: server-side search, filters and paging, with shift and unread counts. */
  async listVolunteers(query: VolunteerListQueryDto, now = new Date()) {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const offset = Math.max(query.offset ?? 0, 0);
    const and: Prisma.VolunteerWhereInput[] = [];
    if (query.status) and.push({ status: query.status });
    const q = query.q?.trim();
    if (q) {
      const like = { contains: q, mode: 'insensitive' as const };
      and.push({ OR: [{ user: { firstName: like } }, { user: { lastName: like } }, { user: { email: like } }, { user: { phone: like } }, { rolePreference: like }, { assignedStation: like }] });
    }
    const upcoming = { status: { in: LIVE_SHIFT_STATUSES }, endsAt: { gt: now } };
    if (query.stationId) and.push({ shifts: { some: { ...upcoming, stationId: query.stationId } } });
    if (query.raceCategoryId) and.push({ shifts: { some: { ...upcoming, raceCategoryId: query.raceCategoryId } } });
    if (query.view === 'unassigned') and.push({ status: 'approved', shifts: { none: upcoming } });
    if (query.view === 'unconfirmed') and.push({ shifts: { some: { status: SHIFT_STATUS.ASSIGNED, endsAt: { gt: now } } } });
    if (query.view === 'on_duty') and.push({ dutyStatus: { in: ['ON_DUTY', 'ON_BREAK'] } });
    const where: Prisma.VolunteerWhereInput = and.length ? { AND: and } : {};

    const [total, rows, statusCounts, unassigned, unconfirmed, onDuty] = await Promise.all([
      this.prisma.volunteer.count({ where }),
      this.prisma.volunteer.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { submittedAt: 'desc' },
        include: {
          user: { select: IDENTITY_SELECT },
          shifts: { where: upcoming, include: SHIFT_INCLUDE, orderBy: { startsAt: 'asc' } },
        },
      }),
      this.prisma.volunteer.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.volunteer.count({ where: { status: 'approved', shifts: { none: upcoming } } }),
      this.prisma.volunteer.count({ where: { shifts: { some: { status: SHIFT_STATUS.ASSIGNED, endsAt: { gt: now } } } } }),
      this.prisma.volunteer.count({ where: { dutyStatus: { in: ['ON_DUTY', 'ON_BREAK'] } } }),
    ]);
    const unread = await this.unreadForStaff(rows.map((r) => r.id));
    const counts: Record<string, number> = { unassigned, unconfirmed, onDuty };
    for (const s of statusCounts) counts[s.status ?? 'pending'] = (counts[s.status ?? 'pending'] ?? 0) + s._count._all;
    return {
      total,
      count: rows.length,
      limit,
      offset,
      counts,
      volunteers: rows.map(({ shifts, ...row }) => ({
        ...withIdentity(row),
        upcomingShifts: shifts.length,
        unconfirmedShifts: shifts.filter((s) => s.status === SHIFT_STATUS.ASSIGNED).length,
        nextShift: shifts[0] ?? null,
        unreadMessages: unread.get(row.id) ?? 0,
      })),
    };
  }

  /** Messages from each volunteer that staff have not read yet. */
  private async unreadForStaff(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.$queryRaw<{ volunteer_id: string; n: number }[]>`
      SELECT m.volunteer_id, COUNT(*)::int AS n
      FROM volunteer_messages m JOIN volunteers v ON v.id = m.volunteer_id
      WHERE m.volunteer_id = ANY(${ids}::uuid[]) AND m.author_role = 'VOLUNTEER'
        AND m.created_at > COALESCE(v.staff_last_read_at, 'epoch'::timestamptz)
      GROUP BY m.volunteer_id`;
    return new Map(rows.map((r) => [r.volunteer_id, Number(r.n)]));
  }

  /** Everything about one volunteer for the admin page. Opening it marks their messages read. */
  async adminVolunteer(id: string, now = new Date()) {
    const row = await this.prisma.volunteer.findUnique({
      where: { id },
      include: {
        user: { select: { ...IDENTITY_SELECT, status: true } },
        shifts: { include: SHIFT_INCLUDE, orderBy: { startsAt: 'asc' } },
        attendance: { orderBy: { checkInAt: 'desc' }, take: 100 },
        messages: { orderBy: { createdAt: 'asc' }, take: 500 },
        incidents: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!row) throw new NotFoundException('Volunteer not found.');
    const unread = row.messages.filter((m) => m.authorRole === 'VOLUNTEER' && (!row.staffLastReadAt || m.createdAt > row.staffLastReadAt)).length;
    await this.prisma.volunteer.update({ where: { id }, data: { staffLastReadAt: now } });
    const [stations, races] = await Promise.all([
      this.prisma.volunteerStation.findMany({ where: { isActive: true, deletedAt: null }, orderBy: [{ kmMark: 'asc' }, { name: 'asc' }], select: { id: true, name: true, role: true, sector: true, capacity: true } }),
      this.raceOptions(),
    ]);
    const { user, ...rest } = row;
    const completed = row.attendance.filter((a) => a.checkOutAt);
    const hoursServed = completed.reduce((s, a) => s + (a.checkOutAt!.getTime() - a.checkInAt.getTime()) / 3_600_000, 0);
    return {
      volunteer: { ...withIdentity({ ...rest, user }), accountStatus: user.status },
      unreadBeforeOpen: unread,
      hoursServed: Math.round(hoursServed * 10) / 10,
      options: { stations, races },
    };
  }

  /**
   * Race-day roster for one day (India time): every shift that day with whether the volunteer has arrived, is on a
   * break, is late or did not show, filtered by station or race.
   */
  async roster(query: { day?: string; stationId?: string; raceCategoryId?: string }, now = new Date()) {
    const day = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) ? query.day : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
    const from = new Date(`${day}T00:00:00+05:30`);
    if (Number.isNaN(from.getTime())) throw new BadRequestException('Use a real date (YYYY-MM-DD).');
    const to = new Date(from.getTime() + 24 * 3_600_000);
    const shifts = await this.prisma.volunteerShift.findMany({
      where: {
        startsAt: { lt: to },
        endsAt: { gt: from },
        status: { in: [...LIVE_SHIFT_STATUSES, SHIFT_STATUS.NO_SHOW] },
        ...(query.stationId ? { stationId: query.stationId } : {}),
        ...(query.raceCategoryId ? { raceCategoryId: query.raceCategoryId } : {}),
      },
      include: {
        ...SHIFT_INCLUDE,
        volunteer: { select: { id: true, dutyStatus: true, dutyStatusAt: true, user: { select: IDENTITY_SELECT } } },
        attendance: { orderBy: { checkInAt: 'desc' } },
      },
      orderBy: [{ startsAt: 'asc' }],
    });
    const t = now.getTime();
    const rows = shifts.map(({ volunteer, attendance, ...shift }) => {
      const open = attendance.find((a) => !a.checkOutAt) ?? null;
      const last = attendance[0] ?? null;
      let state: 'NOT_STARTED' | 'ON_DUTY' | 'ON_BREAK' | 'DONE' | 'LATE' | 'NO_SHOW' | 'UNCONFIRMED';
      if (shift.status === SHIFT_STATUS.NO_SHOW) state = 'NO_SHOW';
      else if (open) state = volunteer.dutyStatus === 'ON_BREAK' ? 'ON_BREAK' : 'ON_DUTY';
      else if (last) state = 'DONE';
      else if (shift.startsAt.getTime() + 15 * 60_000 < t) state = 'LATE';
      else if (shift.status === SHIFT_STATUS.ASSIGNED) state = 'UNCONFIRMED';
      else state = 'NOT_STARTED';
      return {
        shift,
        volunteer: { id: volunteer.id, ...withIdentity({ user: volunteer.user }), dutyStatus: volunteer.dutyStatus, dutyStatusAt: volunteer.dutyStatusAt },
        attendance: open ?? last,
        state,
      };
    });
    const count = (s: string) => rows.filter((r) => r.state === s).length;
    const [stations, races] = await Promise.all([
      this.prisma.volunteerStation.findMany({ where: { deletedAt: null }, orderBy: [{ kmMark: 'asc' }, { name: 'asc' }], select: { id: true, name: true, capacity: true, isActive: true } }),
      this.raceOptions(),
    ]);
    return {
      day,
      summary: {
        expected: rows.length,
        onDuty: count('ON_DUTY'),
        onBreak: count('ON_BREAK'),
        done: count('DONE'),
        late: count('LATE'),
        noShow: count('NO_SHOW'),
        unconfirmed: count('UNCONFIRMED'),
        notStarted: count('NOT_STARTED'),
      },
      rows,
      options: { stations, races },
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Reminders
  // ---------------------------------------------------------------------------------------------

  /** Reminds each volunteer once, about a day before their shift; tells staff how many shifts are still unconfirmed. */
  async runShiftReminders(now = new Date()) {
    const due = await this.prisma.volunteerShift.findMany({
      where: { status: { in: LIVE_SHIFT_STATUSES }, reminderSentAt: null, startsAt: { gt: now, lte: new Date(now.getTime() + SHIFT_REMINDER_MS) } },
      include: { ...SHIFT_INCLUDE, volunteer: { select: { userId: true, status: true } } },
      take: 500,
    });
    let reminded = 0;
    let unconfirmed = 0;
    for (const shift of due) {
      const claimed = await this.prisma.volunteerShift.updateMany({ where: { id: shift.id, reminderSentAt: null }, data: { reminderSentAt: now } });
      if (claimed.count === 0 || shift.volunteer.status !== 'approved') continue;
      reminded++;
      const ask = shift.status === SHIFT_STATUS.ASSIGNED;
      if (ask) unconfirmed++;
      const line = `Reminder: ${describeShift(shift)}.${shift.supervisorName ? ` Supervisor ${shift.supervisorName}${shift.supervisorPhone ? ` (${shift.supervisorPhone})` : ''}.` : ''}${ask ? ' Please confirm or decline it now.' : ''}`;
      await logVolunteerEvent(this.prisma, shift.volunteerId, line, 'SHIFT', shift.id);
      await this.notifyVolunteer(shift.volunteer.userId, ask ? 'Please confirm your shift tomorrow' : 'Your volunteer shift is coming up', line, VOLUNTEER_HREF.shifts);
    }
    if (unconfirmed) {
      await this.notifyStaff('Unconfirmed volunteer shifts', `${unconfirmed} shift(s) starting within 24 hours are not confirmed yet.`, '/admin/volunteer-roster');
    }
    return { reminded, unconfirmed };
  }

  /** Shared with VolunteersService: the next shifts and unread count for the volunteer dashboard. */
  async dashboardExtras(volunteerId: string, volunteerLastReadAt: Date | null) {
    const [shifts, unreadMessages] = await Promise.all([
      this.prisma.volunteerShift.findMany({
        where: { volunteerId },
        include: SHIFT_INCLUDE,
        orderBy: { startsAt: 'asc' },
        take: 50,
      }),
      this.unreadForVolunteer({ id: volunteerId, volunteerLastReadAt }),
    ]);
    return { shifts, unreadMessages };
  }

  /** Records a SYSTEM line (used by VolunteersService for application events). */
  log(volunteerId: string, body: string, topic: VolunteerMessageTopic = 'GENERAL', refId?: string | null, internal = false) {
    return logVolunteerEvent(this.prisma, volunteerId, body, topic, refId, internal);
  }

  // ---------------------------------------------------------------------------------------------
  // Reusable Supervisors (create once, use many times)
  // ---------------------------------------------------------------------------------------------

  listSupervisors() {
    return this.prisma.volunteerSupervisor.findMany({
      include: { _count: { select: { stations: true, shifts: true } } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async createSupervisor(dto: SupervisorDto, actor: VolunteerStaffActor) {
    try {
      const sup = await this.prisma.volunteerSupervisor.create({
        data: {
          name: dto.name.trim(),
          phone: dto.phone.trim(),
          email: dto.email?.trim() || null,
          sector: dto.sector?.trim() || null,
          notes: dto.notes?.trim() || null,
          isActive: dto.isActive ?? true,
        },
        include: { _count: { select: { stations: true, shifts: true } } },
      });
      await this.audit(actor, 'VOLUNTEER_SUPERVISOR_CREATED', `Added supervisor ${sup.name} (${sup.phone})`, sup.id);
      return sup;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('A supervisor with that mobile number already exists.');
      }
      throw err;
    }
  }

  async updateSupervisor(id: string, dto: UpdateSupervisorDto, actor: VolunteerStaffActor) {
    try {
      const sup = await this.prisma.volunteerSupervisor.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          ...(dto.email !== undefined ? { email: dto.email?.trim() || null } : {}),
          ...(dto.sector !== undefined ? { sector: dto.sector?.trim() || null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { _count: { select: { stations: true, shifts: true } } },
      });
      // Keep denormalized name/phone on live shifts in sync.
      await this.prisma.volunteerShift.updateMany({
        where: { supervisorId: id, status: { in: LIVE_SHIFT_STATUSES } },
        data: { supervisorName: sup.name, supervisorPhone: sup.phone },
      });
      await this.audit(actor, 'VOLUNTEER_SUPERVISOR_UPDATED', `Updated supervisor ${sup.name} (${sup.phone})`, sup.id);
      return sup;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Supervisor not found.');
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A supervisor with that mobile number already exists.');
      throw err;
    }
  }

  async deleteSupervisor(id: string, actor: VolunteerStaffActor) {
    try {
      const sup = await this.prisma.volunteerSupervisor.delete({ where: { id } });
      await this.audit(actor, 'VOLUNTEER_SUPERVISOR_DELETED', `Deleted supervisor ${sup.name}`, sup.id);
      return { deleted: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Supervisor not found.');
      throw err;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Reusable Shift Templates (create once, use many times)
  // ---------------------------------------------------------------------------------------------

  listShiftTemplates() {
    return this.prisma.volunteerShiftTemplate.findMany({
      include: { _count: { select: { shifts: true } } },
      orderBy: [{ isActive: 'desc' }, { startTime: 'asc' }, { name: 'asc' }],
    });
  }

  async createShiftTemplate(dto: ShiftTemplateDto, actor: VolunteerStaffActor) {
    try {
      const tpl = await this.prisma.volunteerShiftTemplate.create({
        data: {
          name: dto.name.trim(),
          shiftDate: dto.shiftDate?.trim() || null,
          startTime: dto.startTime,
          endTime: dto.endTime,
          defaultRole: dto.defaultRole || null,
          notes: dto.notes?.trim() || null,
          isActive: dto.isActive ?? true,
        },
        include: { _count: { select: { shifts: true } } },
      });
      await this.audit(actor, 'VOLUNTEER_SHIFT_TEMPLATE_CREATED', `Added shift template ${tpl.name} (${tpl.startTime}-${tpl.endTime})`, tpl.id);
      return tpl;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('A shift template with that name already exists.');
      }
      throw err;
    }
  }

  async updateShiftTemplate(id: string, dto: UpdateShiftTemplateDto, actor: VolunteerStaffActor) {
    try {
      const tpl = await this.prisma.volunteerShiftTemplate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.shiftDate !== undefined ? { shiftDate: dto.shiftDate?.trim() || null } : {}),
          ...(dto.startTime !== undefined ? { startTime: dto.startTime } : {}),
          ...(dto.endTime !== undefined ? { endTime: dto.endTime } : {}),
          ...(dto.defaultRole !== undefined ? { defaultRole: dto.defaultRole || null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { _count: { select: { shifts: true } } },
      });
      await this.audit(actor, 'VOLUNTEER_SHIFT_TEMPLATE_UPDATED', `Updated shift template ${tpl.name}`, tpl.id);
      return tpl;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Shift template not found.');
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A shift template with that name already exists.');
      throw err;
    }
  }

  async deleteShiftTemplate(id: string, actor: VolunteerStaffActor) {
    try {
      const tpl = await this.prisma.volunteerShiftTemplate.delete({ where: { id } });
      await this.audit(actor, 'VOLUNTEER_SHIFT_TEMPLATE_DELETED', `Deleted shift template ${tpl.name}`, tpl.id);
      return { deleted: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Shift template not found.');
      throw err;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Assignable Tasks (admin & volunteer can both mark done)
  // ---------------------------------------------------------------------------------------------

  private readonly taskInclude = {
    volunteer: { select: { id: true, user: { select: { id: true, ...IDENTITY_SELECT } } } },
    station: { select: { id: true, name: true, sector: true } },
    shift: { select: { id: true, startsAt: true, endsAt: true, role: true } },
  } satisfies Prisma.VolunteerTaskInclude;

  private formatTask<T extends { volunteer: { id: string; user: Prisma.UserGetPayload<{ select: { id: true } & typeof IDENTITY_SELECT }> } | null }>(t: T) {
    return {
      ...t,
      volunteer: t.volunteer ? withIdentity(t.volunteer) : null,
    };
  }

  /**
   * Who a task is for: the chosen volunteer; else the volunteer of the chosen shift; else every volunteer posted
   * at the chosen station (a live shift there). Each of them marks it done for themselves.
   */
  private async taskAssignees(
    tasks: Array<{ id: string; volunteerId: string | null; shiftId: string | null; stationId: string | null }>,
  ): Promise<Map<string, string[]>> {
    const stationIds = [...new Set(tasks.filter((t) => !t.volunteerId && !t.shiftId && t.stationId).map((t) => t.stationId as string))];
    const shiftIds = [...new Set(tasks.filter((t) => !t.volunteerId && t.shiftId).map((t) => t.shiftId as string))];
    const [stationShifts, shifts]: [Array<{ stationId: string; volunteerId: string }>, Array<{ id: string; volunteerId: string }>] = await Promise.all([
      stationIds.length
        ? this.prisma.volunteerShift.findMany({ where: { stationId: { in: stationIds }, status: { in: LIVE_SHIFT_STATUSES } }, select: { stationId: true, volunteerId: true } })
        : [],
      shiftIds.length ? this.prisma.volunteerShift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, volunteerId: true } }) : [],
    ]);
    const byStation = new Map<string, Set<string>>();
    for (const s of stationShifts) {
      if (!byStation.has(s.stationId)) byStation.set(s.stationId, new Set());
      byStation.get(s.stationId)!.add(s.volunteerId);
    }
    const shiftOwner = new Map<string, string>(shifts.map((s): [string, string] => [s.id, s.volunteerId]));
    const out = new Map<string, string[]>();
    for (const t of tasks) {
      if (t.volunteerId) out.set(t.id, [t.volunteerId]);
      else if (t.shiftId) out.set(t.id, shiftOwner.has(t.shiftId) ? [shiftOwner.get(t.shiftId)!] : []);
      else if (t.stationId) out.set(t.id, [...(byStation.get(t.stationId) ?? [])]);
      else out.set(t.id, []);
    }
    return out;
  }

  /** Tasks for the admin list, each with who it is for and who has done it ("3 of 5 done"). */
  async listTasks(filter: { status?: string; stationId?: string; volunteerId?: string }) {
    const where: Prisma.VolunteerTaskWhereInput = {};
    if (filter.status && ['PENDING', 'DONE', 'CANCELLED'].includes(filter.status)) where.status = filter.status;
    if (filter.stationId) where.stationId = filter.stationId;
    if (filter.volunteerId) where.volunteerId = filter.volunteerId;
    const rows = await this.prisma.volunteerTask.findMany({
      where,
      include: { ...this.taskInclude, completions: { select: { volunteerId: true, byRole: true, byEmail: true, note: true, completedAt: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 300,
    });
    const assignees = await this.taskAssignees(rows);
    const ids = new Set<string>();
    for (const r of rows) {
      for (const v of assignees.get(r.id) ?? []) ids.add(v);
      for (const c of r.completions) ids.add(c.volunteerId);
    }
    const people = ids.size
      ? await this.prisma.volunteer.findMany({ where: { id: { in: [...ids] } }, select: { id: true, user: { select: IDENTITY_SELECT } } })
      : [];
    const person = new Map(people.map((p) => [p.id, withIdentity(p)]));
    return sortTasks(rows).map(({ completions, ...r }) => {
      const done = new Map(completions.map((c) => [c.volunteerId, c]));
      const forIds = [...new Set([...(assignees.get(r.id) ?? []), ...done.keys()])];
      const people = forIds.map((id) => {
        const p = person.get(id);
        const c = done.get(id);
        return {
          volunteerId: id,
          fullName: p?.fullName ?? 'Volunteer',
          phone: p?.phone ?? null,
          done: Boolean(c) || r.status === 'DONE',
          completedAt: c?.completedAt ?? (r.status === 'DONE' ? r.completedAt : null),
          completedByRole: c?.byRole ?? (r.status === 'DONE' ? r.completedByRole : null),
          note: c?.note ?? null,
        };
      });
      return { ...this.formatTask(r), assignees: people, doneCount: people.filter((p) => p.done).length, assigneeCount: people.length };
    });
  }

  async createTask(dto: VolunteerTaskDto, actor: VolunteerStaffActor) {
    if (!dto.volunteerId && !dto.stationId && !dto.shiftId) {
      throw new BadRequestException('Choose who the task is for: a volunteer, a station, or both.');
    }
    const row = await this.prisma.volunteerTask.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        priority: dto.priority ?? 'MEDIUM',
        status: 'PENDING',
        dueAt: dto.dueAt ? parseInstant(dto.dueAt, 'dueAt') : null,
        volunteerId: dto.volunteerId || null,
        stationId: dto.stationId || null,
        shiftId: dto.shiftId || null,
        createdBy: actor.email,
      },
      include: this.taskInclude,
    }).catch(taskTargetError);
    await this.audit(actor, 'VOLUNTEER_TASK_CREATED', `Created task "${row.title}"`, row.id);
    // Everyone the task is for hears about it (one volunteer, a shift's volunteer, or all posted at the station).
    const forIds = (await this.taskAssignees([row])).get(row.id) ?? [];
    if (forIds.length) {
      const users = await this.prisma.volunteer.findMany({ where: { id: { in: forIds.slice(0, MAX_ANNOUNCE_RECIPIENTS) } }, select: { userId: true } });
      for (const u of users) await this.notifyVolunteer(u.userId, 'New task assigned', row.title, VOLUNTEER_HREF.tasks);
    }
    return this.formatTask(row);
  }

  async updateTask(id: string, dto: UpdateVolunteerTaskDto, actor: VolunteerStaffActor) {
    try {
      const data: Prisma.VolunteerTaskUncheckedUpdateInput = {};
      if (dto.title !== undefined) data.title = dto.title.trim();
      if (dto.description !== undefined) data.description = dto.description?.trim() || null;
      if (dto.priority !== undefined) data.priority = dto.priority;
      if (dto.dueAt !== undefined) data.dueAt = dto.dueAt ? parseInstant(dto.dueAt, 'dueAt') : null;
      if (dto.volunteerId !== undefined) data.volunteerId = dto.volunteerId || null;
      if (dto.stationId !== undefined) data.stationId = dto.stationId || null;
      if (dto.shiftId !== undefined) data.shiftId = dto.shiftId || null;
      if (dto.completionNote !== undefined) data.completionNote = dto.completionNote?.trim() || null;
      if (dto.status !== undefined) {
        data.status = dto.status;
        if (dto.status === 'DONE') {
          data.completedAt = new Date();
          data.completedByRole = 'ADMIN';
          data.completedByEmail = actor.email;
        } else if (dto.status === 'PENDING') {
          data.completedAt = null;
          data.completedByRole = null;
          data.completedByEmail = null;
        }
      }
      const row = await this.prisma.volunteerTask.update({ where: { id }, data, include: this.taskInclude });
      await this.audit(actor, 'VOLUNTEER_TASK_UPDATED', `Updated task "${row.title}" (${row.status})`, row.id);
      return this.formatTask(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Task not found.');
      taskTargetError(err);
    }
  }

  /**
   * Staff mark a task done or not done: for one volunteer (volunteerId given), or the whole task (closes it for
   * everyone / reopens it).
   */
  async setTaskDoneByStaff(id: string, done: boolean, note: string | undefined, actor: VolunteerStaffActor, volunteerId?: string) {
    const existing = await this.prisma.volunteerTask.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found.');
    if (volunteerId) {
      const v = await this.volunteerWithUser(this.prisma, volunteerId);
      if (done) {
        await this.prisma.volunteerTaskCompletion.upsert({
          where: { taskId_volunteerId: { taskId: id, volunteerId } },
          create: { taskId: id, volunteerId, byRole: 'ADMIN', byEmail: actor.email, note: note?.trim() || null },
          update: { byRole: 'ADMIN', byEmail: actor.email, completedAt: new Date(), ...(note?.trim() ? { note: note.trim() } : {}) },
        });
      } else {
        await this.prisma.volunteerTaskCompletion.deleteMany({ where: { taskId: id, volunteerId } });
      }
      await this.audit(actor, done ? 'VOLUNTEER_TASK_DONE' : 'VOLUNTEER_TASK_REOPENED', `${done ? 'Marked done' : 'Reopened'} task "${existing.title}" for ${v.fullName}`, id);
    } else {
      await this.prisma.volunteerTask.update({
        where: { id },
        data: done
          ? { status: 'DONE', completedAt: new Date(), completedByRole: 'ADMIN', completedByEmail: actor.email, completionNote: note?.trim() || existing.completionNote }
          : { status: 'PENDING', completedAt: null, completedByRole: null, completedByEmail: null, completionNote: note?.trim() || null },
      });
      await this.audit(actor, done ? 'VOLUNTEER_TASK_DONE' : 'VOLUNTEER_TASK_REOPENED', `${done ? 'Closed' : 'Reopened'} task "${existing.title}" for everyone`, id);
    }
    return (await this.listTasks({})).find((t) => t.id === id) ?? null;
  }

  async deleteTask(id: string, actor: VolunteerStaffActor) {
    try {
      const row = await this.prisma.volunteerTask.delete({ where: { id } });
      await this.audit(actor, 'VOLUNTEER_TASK_DELETED', `Deleted task "${row.title}"`, row.id);
      return { deleted: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException('Task not found.');
      throw err;
    }
  }

  /** The volunteer's tasks: theirs, their shifts', and their stations'. "Done" is their own tick (or the task closed by staff). */
  async myTasks(userId: string) {
    const v = await this.mine(userId);
    const liveShifts = await this.prisma.volunteerShift.findMany({
      where: { volunteerId: v.id, status: { in: LIVE_SHIFT_STATUSES } },
      select: { id: true, stationId: true },
    });
    const shiftIds = liveShifts.map((s) => s.id);
    const stationIds = [...new Set(liveShifts.map((s) => s.stationId))];
    const or: Prisma.VolunteerTaskWhereInput[] = [{ volunteerId: v.id }];
    if (shiftIds.length) or.push({ volunteerId: null, shiftId: { in: shiftIds } });
    if (stationIds.length) or.push({ volunteerId: null, shiftId: null, stationId: { in: stationIds } });

    const rows = await this.prisma.volunteerTask.findMany({
      where: { status: { not: 'CANCELLED' }, OR: or },
      include: {
        station: { select: { id: true, name: true, sector: true } },
        shift: { select: { id: true, startsAt: true, endsAt: true, role: true } },
        completions: { where: { volunteerId: v.id }, select: { byRole: true, note: true, completedAt: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
    const mineRows = rows.map(({ completions, ...t }) => {
      const my = completions[0];
      const closed = t.status === 'DONE';
      return {
        ...t,
        status: my || closed ? 'DONE' : 'PENDING',
        completedAt: my?.completedAt ?? (closed ? t.completedAt : null),
        completedByRole: my?.byRole ?? (closed ? t.completedByRole : null),
        completedByEmail: null,
        completionNote: my?.note ?? null,
        /** Closed by staff for everyone: the volunteer cannot untick it. */
        closedByStaff: closed,
      };
    });
    return sortTasks(mineRows);
  }

  /** The volunteer ticks (or unticks) a task for themselves only. */
  async setTaskDoneByVolunteer(userId: string, taskId: string, done: boolean, note?: string) {
    const v = await this.mine(userId);
    const visible = await this.myTasks(userId);
    const task = visible.find((t) => t.id === taskId);
    if (!task) throw new NotFoundException('Task not found.');
    if (done) {
      await this.prisma.volunteerTaskCompletion.upsert({
        where: { taskId_volunteerId: { taskId, volunteerId: v.id } },
        create: { taskId, volunteerId: v.id, byRole: 'VOLUNTEER', byEmail: v.email ?? null, note: note?.trim() || null },
        update: { byRole: 'VOLUNTEER', byEmail: v.email ?? null, completedAt: new Date(), note: note?.trim() || null },
      });
    } else {
      if (task.closedByStaff) throw new BadRequestException('The organisers closed this task for everyone. Message them if it is not done.');
      await this.prisma.volunteerTaskCompletion.deleteMany({ where: { taskId, volunteerId: v.id } });
    }
    await logVolunteerEvent(this.prisma, v.id, `${done ? 'Marked done' : 'Marked not done'}: task "${task.title}".`, 'GENERAL', taskId);
    return (await this.myTasks(userId)).find((t) => t.id === taskId) ?? null;
  }
}
