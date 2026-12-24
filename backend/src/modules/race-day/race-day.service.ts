import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { raceDate } from '../../common/constants/event';
import { ListArrivalsQueryDto, MarkArrivalDto, RunnerCheckInDto } from './dto/race-day.dto';
import { MapsFetch, defaultMapsFetch, resolveMapsLink } from './maps-link';
import { ARRIVAL_METHOD, arrivalVerdict, checkInWindow, publicLocation, runnerCheckInAlwaysOpen, windowState } from './race-day.rules';

export interface RaceDayActor {
  id: string;
  email: string;
  role: string;
}

/** Only a paid entry can check in or be marked as arrived. */
const PAID = 'CONFIRMED';
const PAGE_SIZE = 50;

const trimOrNull = (v: string | null | undefined) => (v == null ? null : v.trim() || null);

const LOCATION_SELECT = { locationName: true, locationDirections: true, latitude: true, longitude: true, checkInRadiusM: true } as const;

/**
 * Race day: each runner checks in against the location of the race they are registered for (set by staff on the
 * race category), and staff see and correct arrivals per race.
 */
@Injectable()
export class RaceDayService {
  /** Overridable in tests so they never reach the network. */
  mapsFetch: MapsFetch = defaultMapsFetch;

  constructor(private readonly prisma: PrismaService) {}

  private async audit(actor: RaceDayActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: String(actor.role), action, targetType: 'RACE_DAY', targetId, summary: summary.slice(0, 400) },
    });
  }

  /** Coordinates from a pasted Google Maps link (short links are followed) or "lat, lng" text. */
  resolveMapsLink(link: string) {
    return resolveMapsLink(link, this.mapsFetch);
  }

  private windowFor(category: { startTime: string; cutoffMinutes: number }, now: Date) {
    const window = checkInWindow(raceDate(), category.startTime, category.cutoffMinutes);
    return { opensAt: window.opensAt.toISOString(), closesAt: window.closesAt.toISOString(), state: windowState(window, now, runnerCheckInAlwaysOpen()) };
  }

  // ============================================================================ runner (race day)

  /** The runner's paid races, each with its location, the check-in window and whether they have arrived. */
  async myRaceDay(userId: string, now = new Date()) {
    const regs = await this.prisma.runnerRegistration.findMany({
      where: { userId, paymentStatus: PAID },
      orderBy: { createdAt: 'asc' },
      include: {
        raceCategory: true,
        arrival: { select: { arrivedAt: true, method: true, distanceM: true } },
      },
    });
    return {
      raceDate: raceDate(),
      races: regs.map((r) => {
        const c = r.raceCategory;
        const location = publicLocation(c);
        return {
          registrationId: r.id,
          registrationNumber: r.registrationNumber,
          bibNumber: r.bibNumber,
          category: { id: c.id, distance: c.distance, title: c.title, startTime: c.startTime, cutoffMinutes: c.cutoffMinutes },
          location: location ? { ...location, checkInRadiusM: c.checkInRadiusM } : null,
          window: this.windowFor(c, now),
          arrival: r.arrival ? { arrivedAt: r.arrival.arrivedAt.toISOString(), method: r.arrival.method, distanceM: r.arrival.distanceM } : null,
        };
      }),
    };
  }

  /**
   * The runner's phone position is compared with the location of the race this entry is for. Close enough
   * (radius plus a little GPS error) during the check-in window: the arrival is recorded. Too far or too
   * imprecise: nothing is recorded and the runner is told how far away they are.
   */
  async checkIn(userId: string, dto: RunnerCheckInDto, now = new Date()) {
    const reg = await this.prisma.runnerRegistration.findFirst({
      where: { id: dto.registrationId, userId },
      include: { raceCategory: true, arrival: true },
    });
    if (!reg) throw new NotFoundException('Race entry not found.');
    if (reg.paymentStatus !== PAID) throw new BadRequestException('Only paid race entries can check in.');
    if (reg.arrival) return { status: 'ALREADY' as const, arrivedAt: reg.arrival.arrivedAt.toISOString() };

    const race = reg.raceCategory;
    const location = publicLocation(race);
    if (!location) throw new BadRequestException(`The organisers have not set the location of the ${race.distance} race yet.`);
    const window = this.windowFor(race, now);
    if (window.state === 'NOT_YET_OPEN') {
      throw new BadRequestException(`Check-in opens at ${new Date(window.opensAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}.`);
    }
    if (window.state === 'CLOSED') throw new BadRequestException('Check-in for your race has closed. Please see the organisers at the start.');

    const verdict = arrivalVerdict({ latitude: dto.latitude, longitude: dto.longitude, accuracyM: dto.accuracyM }, { ...location, checkInRadiusM: race.checkInRadiusM });
    if (verdict.status !== 'ARRIVED') return verdict;

    try {
      const arrival = await this.prisma.runnerArrival.create({
        data: {
          registrationId: reg.id,
          method: ARRIVAL_METHOD.GPS,
          latitude: dto.latitude,
          longitude: dto.longitude,
          accuracyM: dto.accuracyM != null ? Math.round(dto.accuracyM) : null,
          distanceM: verdict.distanceM,
          arrivedAt: now,
        },
      });
      return { status: 'ARRIVED' as const, distanceM: verdict.distanceM, arrivedAt: arrival.arrivedAt.toISOString() };
    } catch (err) {
      // A second tap (or another device) got there first.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.runnerArrival.findUnique({ where: { registrationId: reg.id } });
        return { status: 'ALREADY' as const, arrivedAt: (existing?.arrivedAt ?? now).toISOString() };
      }
      throw err;
    }
  }

  // ============================================================================ arrivals (staff)

  /** Paid runners with whether they have arrived (all races or one), plus per-race totals for the summary. */
  async listArrivals(query: ListArrivalsQueryDto) {
    const page = query.page ?? 1;
    const status = query.status ?? 'all';
    const q = query.q?.trim();
    const where: Prisma.RunnerRegistrationWhereInput = {
      paymentStatus: PAID,
      ...(query.categoryId ? { raceCategoryId: query.categoryId } : {}),
      ...(status === 'arrived' ? { arrival: { isNot: null } } : status === 'missing' ? { arrival: { is: null } } : {}),
      ...(q
        ? {
            OR: [
              { registrationNumber: { contains: q, mode: 'insensitive' } },
              { bibNumber: { contains: q, mode: 'insensitive' } },
              { bibName: { contains: q, mode: 'insensitive' } },
              { user: { email: { contains: q, mode: 'insensitive' } } },
              { user: { firstName: { contains: q, mode: 'insensitive' } } },
              { user: { lastName: { contains: q, mode: 'insensitive' } } },
              { user: { phone: { contains: q } } },
            ],
          }
        : {}),
    };

    const [total, rows, categories, paidByCategory, arrivedByCategory] = await Promise.all([
      this.prisma.runnerRegistration.count({ where }),
      this.prisma.runnerRegistration.findMany({
        where,
        orderBy: [{ bibNumber: 'asc' }, { registrationNumber: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          user: { select: { firstName: true, lastName: true, email: true, phone: true } },
          raceCategory: { select: { id: true, distance: true, title: true } },
          arrival: true,
        },
      }),
      this.prisma.eventCategoryConfig.findMany({
        orderBy: { fee: 'desc' },
        select: { id: true, distance: true, title: true, startTime: true, cutoffMinutes: true, ...LOCATION_SELECT },
      }),
      this.prisma.runnerRegistration.groupBy({ by: ['raceCategoryId'], where: { paymentStatus: PAID }, _count: { _all: true } }),
      this.prisma.runnerRegistration.groupBy({ by: ['raceCategoryId'], where: { paymentStatus: PAID, arrival: { isNot: null } }, _count: { _all: true } }),
    ]);

    const count = (list: { raceCategoryId: string; _count: { _all: number } }[], id: string) => list.find((x) => x.raceCategoryId === id)?._count._all ?? 0;
    const now = new Date();
    return {
      raceDate: raceDate(),
      page,
      pageSize: PAGE_SIZE,
      total,
      summary: categories.map((c) => ({
        categoryId: c.id,
        distance: c.distance,
        title: c.title,
        location: publicLocation(c),
        window: this.windowFor(c, now),
        paid: count(paidByCategory, c.id),
        arrived: count(arrivedByCategory, c.id),
      })),
      runners: rows.map((r) => ({
        registrationId: r.id,
        registrationNumber: r.registrationNumber,
        bibNumber: r.bibNumber,
        name: [r.user.firstName, r.user.lastName].filter(Boolean).join(' ').trim() || r.bibName,
        email: r.user.email,
        phone: r.user.phone,
        category: r.raceCategory,
        arrival: r.arrival
          ? {
              id: r.arrival.id,
              method: r.arrival.method,
              arrivedAt: r.arrival.arrivedAt.toISOString(),
              distanceM: r.arrival.distanceM,
              accuracyM: r.arrival.accuracyM,
              markedBy: r.arrival.markedBy,
              note: r.arrival.note,
            }
          : null,
      })),
    };
  }

  /** Staff mark a runner as arrived (no phone, GPS trouble). The time is now; no position is stored. */
  async markArrival(dto: MarkArrivalDto, actor: RaceDayActor) {
    const reg = await this.prisma.runnerRegistration.findUnique({
      where: { id: dto.registrationId },
      include: { raceCategory: { select: { distance: true } }, arrival: true },
    });
    if (!reg) throw new NotFoundException('Race entry not found.');
    if (reg.paymentStatus !== PAID) throw new BadRequestException('Only paid race entries can be marked as arrived.');
    if (reg.arrival) throw new ConflictException(`${reg.registrationNumber} is already marked as arrived.`);
    try {
      const arrival = await this.prisma.runnerArrival.create({
        data: { registrationId: reg.id, method: ARRIVAL_METHOD.STAFF, markedBy: actor.email, note: trimOrNull(dto.note) },
      });
      await this.audit(actor, 'RUNNER_ARRIVAL_MARKED', `Marked ${reg.registrationNumber} (${reg.raceCategory.distance}) as arrived`, arrival.id);
      return arrival;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException(`${reg.registrationNumber} is already marked as arrived.`);
      throw err;
    }
  }

  async updateArrivalNote(id: string, note: string, actor: RaceDayActor) {
    const arrival = await this.prisma.runnerArrival.findUnique({ where: { id }, include: { registration: { select: { registrationNumber: true } } } });
    if (!arrival) throw new NotFoundException('Arrival not found.');
    const updated = await this.prisma.runnerArrival.update({ where: { id }, data: { note: trimOrNull(note) } });
    await this.audit(actor, 'RUNNER_ARRIVAL_UPDATED', `Updated the arrival note of ${arrival.registration.registrationNumber}`, id);
    return updated;
  }

  /** Undo an arrival recorded by mistake; the runner can check in again. */
  async removeArrival(id: string, actor: RaceDayActor) {
    const arrival = await this.prisma.runnerArrival.findUnique({ where: { id }, include: { registration: { select: { registrationNumber: true } } } });
    if (!arrival) throw new NotFoundException('Arrival not found.');
    await this.prisma.runnerArrival.delete({ where: { id } });
    await this.audit(actor, 'RUNNER_ARRIVAL_REMOVED', `Removed the ${arrival.method === ARRIVAL_METHOD.GPS ? 'GPS check-in' : 'staff mark'} of ${arrival.registration.registrationNumber}`, id);
    return { deleted: true, id };
  }
}
