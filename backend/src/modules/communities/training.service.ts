import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { publicFileUrl } from '../storage/public-url';
import { CommunitiesService } from './communities.service';
import type { CheckInDto, ExtraSessionDto, MarkAttendanceDto, TrainingSlotDto } from './dto/training.dto';
import { AttendanceStatus, DEFAULT_OPENS_BEFORE_MIN, Timed, closesAt, isOpen, istDate, istInstant, istTime, judgePosition, opensAt, slotSessions, statusOf } from './training.rules';

const DAY_MS = 86_400_000;
/** How far back sessions are filled in from the schedule, and how far ahead they can be seen and cancelled. */
const LOOKBACK_DAYS = 400;
const AHEAD_DAYS = 14;

export interface SessionView {
  id: string;
  startsAt: string;
  endsAt: string;
  /** The attendance time frame. */
  opensAt: string;
  closesAt: string;
  extra: boolean;
  cancelled: boolean;
}

const sessionView = (s: Timed & { id: string; extra: boolean; cancelledAt: Date | null }): SessionView => ({
  id: s.id,
  startsAt: s.startsAt.toISOString(),
  endsAt: s.endsAt.toISOString(),
  opensAt: opensAt(s).toISOString(),
  closesAt: closesAt(s).toISOString(),
  extra: s.extra,
  cancelled: s.cancelledAt !== null,
});

const slotView = (s: { weekday: number; startTime: string; endTime: string; opensBeforeMin: number; closesBeforeEndMin: number }) => ({
  weekday: s.weekday,
  start: s.startTime,
  end: s.endTime,
  opensBeforeMin: s.opensBeforeMin,
  closesBeforeEndMin: s.closesBeforeEndMin,
});

/** The chosen time frame, or the default, refused when it would close before it opens. */
function attendanceWindow(start: string, end: string, chosen: { opensBeforeMin?: number; closesBeforeEndMin?: number }) {
  const opensBeforeMin = chosen.opensBeforeMin ?? DEFAULT_OPENS_BEFORE_MIN;
  const closesBeforeEndMin = chosen.closesBeforeEndMin ?? 0;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  if (minutes(end) - closesBeforeEndMin <= minutes(start) - opensBeforeMin) throw new BadRequestException('Attendance must close after it opens.');
  return { opensBeforeMin, closesBeforeEndMin };
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const present = (s: AttendanceStatus) => s === 'PRESENT' || s === 'LATE';

/**
 * Training attendance for a community. Members check in by GPS while a session is open; the owner
 * (school, club or company) and its community admins set the schedule, read the history and correct it.
 */
@Injectable()
export class TrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly communities: CommunitiesService,
  ) {}

  private async member(userId: string, communityId: string) {
    await this.communities.actor(userId);
    const row = await this.prisma.communityMember.findFirst({
      where: { userId, communityId, community: { deletedAt: null } },
      select: { role: true, joinedAt: true, community: { select: { ownerId: true, frozenAt: true } } },
    });
    if (!row) throw new NotFoundException('Community not found.');
    return { ...row, canManage: row.community.ownerId === userId || row.role === 'ADMIN' };
  }

  private async manager(userId: string, communityId: string) {
    await this.communities.actor(userId);
    return this.communities.managedCommunity(userId, communityId);
  }

  private async writableManager(userId: string, communityId: string) {
    const community = await this.manager(userId, communityId);
    if (community.frozenAt) throw new ForbiddenException('This community has been frozen by the organisers.');
    return community;
  }

  /** Creates the sessions the weekly slots call for that do not exist yet. */
  private async materialise(communityId: string, now: Date): Promise<void> {
    const slots = await this.prisma.trainingSchedule.findMany({ where: { communityId } });
    if (slots.length === 0) return;
    const earliest = Math.min(...slots.map((s) => s.createdAt.getTime()));
    const from = istDate(new Date(Math.max(earliest, now.getTime() - LOOKBACK_DAYS * DAY_MS)));
    const to = istDate(new Date(now.getTime() + AHEAD_DAYS * DAY_MS));
    const data = slotSessions(slots, from, to).map((s) => ({ communityId, ...s }));
    if (data.length) await this.prisma.trainingSession.createMany({ data, skipDuplicates: true });
  }

  /** What a member sees: whether they can check in now, what is next, and their own history. */
  async mine(userId: string, communityId: string, now = new Date()) {
    const me = await this.member(userId, communityId);
    await this.materialise(communityId, now);
    const [ground, slots, sessions] = await Promise.all([
      this.prisma.communityGround.findUnique({ where: { communityId }, select: { latitude: true, longitude: true, radiusM: true } }),
      this.prisma.trainingSchedule.findMany({ where: { communityId }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] }),
      this.prisma.trainingSession.findMany({
        where: { communityId, deletedAt: null, endsAt: { gt: me.joinedAt }, OR: [{ startsAt: { lte: new Date(now.getTime() + AHEAD_DAYS * DAY_MS) } }, { extra: true }] },
        orderBy: { startsAt: 'desc' },
        take: 120,
        include: { attendance: { where: { userId } } },
      }),
    ]);
    const live = sessions.filter((s) => !s.cancelledAt);
    const openOnes = live.filter((s) => isOpen(s, now)).reverse();
    // With two sessions open at once, offer the one not yet attended.
    const open = openOnes.find((s) => !s.attendance[0]) ?? openOnes[0];
    const next = [...live].reverse().find((s) => s.startsAt > now && closesAt(s) > now && !isOpen(s, now));
    const history = live
      .filter((s) => s.startsAt <= now || (s.attendance[0] && !s.attendance[0].removedAt))
      .slice(0, 60)
      .map((s) => ({ ...sessionView(s), status: statusOf(s, s.attendance[0], now) }));
    const counted = history.filter((h) => h.status !== 'NOT_YET');
    return {
      canManage: me.canManage,
      locationSet: ground?.latitude != null && ground.longitude != null,
      radiusM: ground?.radiusM ?? null,
      slots: slots.map(slotView),
      open: open && !me.community.frozenAt ? { ...sessionView(open), status: statusOf(open, open.attendance[0], now), removed: !!open.attendance[0]?.removedAt } : null,
      next: next ? sessionView(next) : null,
      history,
      attended: counted.filter((h) => present(h.status)).length,
      total: counted.length,
    };
  }

  /** Marks the caller present at the open session, when their position is at the ground. The position is not stored. */
  async checkIn(userId: string, communityId: string, at: CheckInDto, now = new Date()): Promise<{ status: AttendanceStatus; distanceM: number }> {
    const me = await this.member(userId, communityId);
    if (me.community.frozenAt) throw new ForbiddenException('This community has been frozen by the organisers.');
    await this.materialise(communityId, now);
    const [ground, sessions] = await Promise.all([
      this.prisma.communityGround.findUnique({ where: { communityId }, select: { latitude: true, longitude: true, radiusM: true } }),
      this.prisma.trainingSession.findMany({
        where: { communityId, deletedAt: null, cancelledAt: null, endsAt: { gte: now }, startsAt: { lte: new Date(now.getTime() + DAY_MS) } },
        orderBy: { startsAt: 'asc' },
        include: { attendance: { where: { userId } } },
      }),
    ]);
    if (ground?.latitude == null || ground.longitude == null) throw new ConflictException('The ground location has not been set yet.');
    const open = sessions.filter((s) => isOpen(s, now));
    if (open.length === 0) throw new ConflictException('No training session is open right now.');
    const session = open.find((s) => !s.attendance[0]);
    if (!session) {
      if (open.some((s) => s.attendance[0]?.removedAt)) throw new ConflictException('A manager removed your attendance for this session. Speak to them.');
      throw new ConflictException('You have already marked attendance for this session.');
    }
    const verdict = judgePosition({ latitude: ground.latitude, longitude: ground.longitude, radiusM: ground.radiusM }, at);
    if ('reason' in verdict) throw new BadRequestException(verdict.reason);
    try {
      const record = await this.prisma.trainingAttendance.create({
        data: { sessionId: session.id, userId, markedAt: now, distanceM: verdict.distanceM, accuracyM: Math.round(at.accuracy) },
      });
      return { status: statusOf(session, record, now), distanceM: verdict.distanceM };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You have already marked attendance for this session.');
      throw e;
    }
  }

  /** Replaces the weekly schedule. Past sessions stay as they were; untouched future ones are rebuilt. */
  async setSchedule(userId: string, communityId: string, slots: TrainingSlotDto[], now = new Date()): Promise<{ saved: number }> {
    await this.writableManager(userId, communityId);
    if (slots.some((s) => s.end <= s.start)) throw new BadRequestException('Each session must end after it starts.');
    if (new Set(slots.map((s) => `${s.weekday} ${s.start}`)).size !== slots.length) throw new BadRequestException('Two slots start at the same time on the same day.');
    const windows = slots.map((s) => ({ ...s, ...attendanceWindow(s.start, s.end, s) }));
    // Record what the old schedule already gave before it is gone.
    await this.materialise(communityId, now);
    const existing = await this.prisma.trainingSchedule.findMany({ where: { communityId } });
    const key = (weekday: number, start: string, end: string) => `${weekday} ${start} ${end}`;
    const wanted = new Set(slots.map((s) => key(s.weekday, s.start, s.end)));
    const kept = existing.filter((s) => wanted.has(key(s.weekday, s.startTime, s.endTime)));
    const keptKeys = new Set(kept.map((s) => key(s.weekday, s.startTime, s.endTime)));
    const added = slots.filter((s) => !keptKeys.has(key(s.weekday, s.start, s.end)));
    const gone = existing.filter((s) => !kept.includes(s));
    // Weekly dates still to come with no attendance. Those of removed slots go, cancelled ones included, so none
    // linger at an old time. Deleted dates of a slot being added are forgotten, so it starts afresh.
    const upcoming = await this.prisma.trainingSession.findMany({
      where: { communityId, extra: false, startsAt: { gt: now }, attendance: { none: {} } },
      select: { id: true, startsAt: true, deletedAt: true },
    });
    const changed = kept.flatMap((slot) => {
      const next = windows.find((s) => key(s.weekday, s.start, s.end) === key(slot.weekday, slot.startTime, slot.endTime))!;
      const same = next.opensBeforeMin === slot.opensBeforeMin && next.closesBeforeEndMin === slot.closesBeforeEndMin;
      return same ? [] : [{ slot, data: { opensBeforeMin: next.opensBeforeMin, closesBeforeEndMin: next.closesBeforeEndMin } }];
    });
    // Weekly dates not yet over take a changed time frame, attendance already marked or not.
    const unfinished = changed.length
      ? await this.prisma.trainingSession.findMany({ where: { communityId, extra: false, endsAt: { gt: now } }, select: { id: true, startsAt: true } })
      : [];
    const at = (weekday: number, startTime: string) => `${weekday} ${startTime}`;
    const slotOf = (d: Date) => at(new Date(`${istDate(d)}T00:00:00Z`).getUTCDay(), istTime(d));
    const goneSlots = new Set(gone.map((s) => at(s.weekday, s.startTime)));
    const addedSlots = new Set(added.map((s) => at(s.weekday, s.start)));
    const stale = upcoming.filter((s) => goneSlots.has(slotOf(s.startsAt)) || (s.deletedAt && addedSlots.has(slotOf(s.startsAt)))).map((s) => s.id);
    await this.prisma.$transaction([
      this.prisma.trainingSession.deleteMany({ where: { id: { in: stale } } }),
      this.prisma.trainingSchedule.deleteMany({ where: { id: { in: gone.map((s) => s.id) } } }),
      this.prisma.trainingSchedule.createMany({
        data: added.map((s) => {
          const { opensBeforeMin, closesBeforeEndMin } = attendanceWindow(s.start, s.end, s);
          return { communityId, weekday: s.weekday, startTime: s.start, endTime: s.end, opensBeforeMin, closesBeforeEndMin, createdAt: now };
        }),
      }),
      ...changed.flatMap(({ slot, data }) => [
        this.prisma.trainingSchedule.update({ where: { id: slot.id }, data }),
        this.prisma.trainingSession.updateMany({ where: { id: { in: unfinished.filter((s) => slotOf(s.startsAt) === at(slot.weekday, slot.startTime)).map((s) => s.id) } }, data }),
      ]),
    ]);
    await this.materialise(communityId, now);
    return { saved: slots.length };
  }

  /** Adds a one-off session. */
  async addSession(userId: string, communityId: string, dto: ExtraSessionDto, now = new Date()): Promise<SessionView> {
    await this.writableManager(userId, communityId);
    const times = this.sessionTimes(dto, now);
    try {
      const gone = await this.prisma.trainingSession.findFirst({ where: { communityId, startsAt: times.startsAt, deletedAt: { not: null } } });
      if (gone) {
        return sessionView(await this.prisma.trainingSession.update({ where: { id: gone.id }, data: { ...times, extra: true, cancelledAt: null, deletedAt: null } }));
      }
      return sessionView(await this.prisma.trainingSession.create({ data: { communityId, ...times, extra: true } }));
    } catch (e) {
      throw this.clash(e);
    }
  }

  /** Moves a one-off session. Refused once anyone's attendance is recorded on it. */
  async updateSession(userId: string, communityId: string, sessionId: string, dto: ExtraSessionDto, now = new Date()): Promise<SessionView> {
    await this.writableManager(userId, communityId);
    const session = await this.untouchedExtra(communityId, sessionId);
    const times = this.sessionTimes(dto, now);
    try {
      return sessionView(await this.prisma.trainingSession.update({ where: { id: session.id }, data: times }));
    } catch (e) {
      throw this.clash(e);
    }
  }

  /** Deletes any session together with its attendance. A weekly date is kept, marked, so it does not come back. */
  async deleteSession(userId: string, communityId: string, sessionId: string, now = new Date()): Promise<{ deleted: true }> {
    await this.writableManager(userId, communityId);
    const session = await this.session(communityId, sessionId);
    if (session.extra) {
      await this.prisma.trainingSession.delete({ where: { id: session.id } });
    } else {
      await this.prisma.$transaction([
        this.prisma.trainingAttendance.deleteMany({ where: { sessionId: session.id } }),
        this.prisma.trainingSession.update({ where: { id: session.id }, data: { deletedAt: now } }),
      ]);
    }
    return { deleted: true };
  }

  private sessionTimes(dto: ExtraSessionDto, now: Date) {
    const startsAt = istInstant(dto.date, dto.start);
    const endsAt = istInstant(dto.date, dto.end);
    if (istDate(startsAt) !== dto.date) throw new BadRequestException('Choose a real date.');
    if (endsAt <= startsAt) throw new BadRequestException('The session must end after it starts.');
    if (endsAt <= now) throw new BadRequestException('That session would already be over.');
    if (startsAt.getTime() > now.getTime() + 90 * DAY_MS) throw new BadRequestException('Add sessions up to 90 days ahead.');
    return { startsAt, endsAt, ...attendanceWindow(dto.start, dto.end, dto) };
  }

  private clash(e: unknown) {
    return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' ? new ConflictException('There is already a session starting then.') : e;
  }

  private async untouchedExtra(communityId: string, sessionId: string) {
    const session = await this.prisma.trainingSession.findFirst({ where: { id: sessionId, communityId, deletedAt: null }, include: { _count: { select: { attendance: true } } } });
    if (!session) throw new NotFoundException('Session not found.');
    if (!session.extra) throw new ConflictException('This date comes from the weekly days. Cancel it, or change the weekly days.');
    if (session._count.attendance > 0) throw new ConflictException('Attendance is recorded on this session. Cancel it instead.');
    return session;
  }

  async cancelSession(userId: string, communityId: string, sessionId: string, cancelled: boolean, now = new Date()): Promise<SessionView> {
    await this.writableManager(userId, communityId);
    const session = await this.session(communityId, sessionId);
    return sessionView(await this.prisma.trainingSession.update({ where: { id: session.id }, data: { cancelledAt: cancelled ? now : null } }));
  }

  private async session(communityId: string, sessionId: string) {
    const session = await this.prisma.trainingSession.findFirst({ where: { id: sessionId, communityId, deletedAt: null } });
    if (!session) throw new NotFoundException('Session not found.');
    return session;
  }

  /** Current members with what counts for attendance. The owner is listed only where they checked in. */
  private async roster(communityId: string) {
    return this.prisma.communityMember.findMany({
      where: { communityId },
      orderBy: [{ user: { firstName: 'asc' } }, { user: { lastName: 'asc' } }],
      select: { userId: true, role: true, joinedAt: true, user: { select: { firstName: true, lastName: true, avatarKey: true } } },
    });
  }

  /** Everything a manager needs for a period: the sessions, and each member's status at each. */
  async report(userId: string, communityId: string, days = 30, now = new Date()) {
    await this.manager(userId, communityId);
    await this.materialise(communityId, now);
    const [sessions, members, slots] = await Promise.all([
      this.prisma.trainingSession.findMany({
        where: {
          communityId,
          deletedAt: null,
          startsAt: { gte: new Date(now.getTime() - days * DAY_MS) },
          // Weekly dates two weeks ahead; one-off sessions however far ahead they were added.
          OR: [{ startsAt: { lte: new Date(now.getTime() + AHEAD_DAYS * DAY_MS) } }, { extra: true }],
        },
        orderBy: { startsAt: 'desc' },
        include: { attendance: true },
      }),
      this.roster(communityId),
      this.prisma.trainingSchedule.findMany({ where: { communityId }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] }),
    ]);
    const totals = new Map(members.map((m) => [m.userId, { attended: 0, late: 0, total: 0 }]));
    const rows = sessions.map((s) => {
      const byUser = new Map(s.attendance.map((a) => [a.userId, a]));
      const marks = members.flatMap((m) => {
        const record = byUser.get(m.userId);
        const attendedIt = !!record && !record.removedAt;
        if (!attendedIt && (m.role === 'OWNER' || s.endsAt <= m.joinedAt)) return [];
        const status = statusOf(s, record, now);
        if (!s.cancelledAt && status !== 'NOT_YET') {
          const t = totals.get(m.userId)!;
          t.total += 1;
          if (present(status)) t.attended += 1;
          if (status === 'LATE') t.late += 1;
        }
        return [{
          userId: m.userId,
          status,
          markedAt: attendedIt ? record.markedAt.toISOString() : null,
          distanceM: attendedIt ? record.distanceM : null,
          byManager: !!record?.recordedById,
          note: record?.note ?? null,
        }];
      });
      return { ...sessionView(s), marks };
    });
    return {
      slots: slots.map(slotView),
      sessions: rows,
      members: members
        .filter((m) => m.role !== 'OWNER' || totals.get(m.userId)!.total > 0)
        .map((m) => ({ userId: m.userId, name: fullName(m.user), avatarUrl: publicFileUrl(m.user.avatarKey), ...totals.get(m.userId)! })),
    };
  }

  /** A manager marks a member present, or removes their attendance, with a reason. */
  async mark(userId: string, communityId: string, sessionId: string, memberId: string, dto: MarkAttendanceDto, now = new Date()) {
    await this.writableManager(userId, communityId);
    const session = await this.session(communityId, sessionId);
    if (session.cancelledAt) throw new ConflictException('This session was cancelled.');
    if (now.getTime() < session.startsAt.getTime()) throw new ConflictException('This session has not started yet.');
    const member = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId: memberId } }, select: { userId: true } });
    if (!member) throw new NotFoundException('That person is not in this community.');
    const change = dto.present
      ? { removedAt: null, recordedById: userId, note: dto.reason, markedAt: now, distanceM: null, accuracyM: null }
      : { removedAt: now, recordedById: userId, note: dto.reason };
    await this.prisma.trainingAttendance.upsert({
      where: { sessionId_userId: { sessionId, userId: memberId } },
      create: { sessionId, userId: memberId, ...change },
      update: change,
    });
    return { present: dto.present };
  }
}
