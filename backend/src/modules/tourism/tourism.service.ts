import { randomInt, randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, type TourismBooking, type TourismPackage } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { detectImage } from '../storage/image-type';
import { publicFileUrl } from '../storage/public-url';
import { StorageService } from '../storage/storage.service';
import { displayName, normalizeMobile } from '../users/users.service';
import type {
  AdminEditTourismBookingDto,
  AdminUpdateTourismPackageDto,
  CreateTourismBookingDto,
  CreateTourismPackageDto,
  MarkTourismRefundedDto,
  PackageDecision,
  UpdateTourismPackageDto,
} from './dto/tourism.dto';
import {
  BOOKING_STATUS,
  MAX_OPEN_REQUESTS_PER_GUEST,
  ORDER_STATUS,
  PACKAGE_STATUS,
  PAY_HOURS,
  PAY_REMINDER_HOURS,
  REFUND_STATUS,
  RESPOND_HOURS,
  RESPOND_REMINDER_HOURS,
  REVIEWED_FIELDS,
  REVIEW_REPLIES_PER_REVIEW,
  TOURISM_AMENITIES,
  PARTNER_DOC_TYPES,
  addDays,
  cleanAmenities,
  dayKey,
  daysBetween,
  eachDay,
  firstFullDay,
  googleMapsUrlProblem,
  holdsCapacity,
  istInstant,
  packageProblem,
  parseDay,
  quoteBooking,
  remainingByDay,
  todayInIndia,
  type PackageInput,
} from './tourism.rules';
import { holdingBookings, lockPackage } from './tourism.util';
import {
  type RatingSummary,
  bookingAdminView,
  bookingGuestView,
  bookingPartnerView,
  packageOwnerView,
  packagePublicView,
  partnerPublicView,
  reviewPublicView,
  startLineView,
} from './tourism.views';

export const MAX_PACKAGE_PHOTO_BYTES = 3 * 1024 * 1024;
/** How many days of availability a package page shows at most. */
const AVAILABILITY_DAYS = 120;
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface TourismActor {
  id: string;
  email: string;
  role: string;
}

/** A reason shown to the other side must say something. */
function requireReason(reason: string | undefined): string {
  const r = (reason ?? '').trim();
  if (r.length < 3) throw new BadRequestException('Please give a short reason (it is shown to the other side).');
  return r.slice(0, 500);
}

/** A time as people in India read it, e.g. "21 Dec 2026, 6:30 pm". */
function istTime(d: Date): string {
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

/** Statuses in which a booking is still "live" and can be cancelled. */
const OPEN_STATUSES: string[] = [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED];

/**
 * The tourism marketplace: partners publish packages, staff review them, guests book, partners accept, guests pay
 * (TourismPaymentsService), and staff oversee cancellations and refunds.
 */
const STALE_PACKAGE = 'This package was changed by someone else after you opened it. Reload to see the latest version, then try again.';

@Injectable()
export class TourismService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ================================================================ shared

  /**
   * Requests and unpaid acceptances past their deadline become EXPIRED (their capacity is already free), and both
   * sides are told. Each row is claimed with a status-guarded update, so a page load and the timer (or two API
   * instances) never notify twice.
   */
  async expireStale(now = new Date()) {
    const stale = await this.prisma.tourismBooking.findMany({
      where: {
        OR: [
          { status: BOOKING_STATUS.REQUESTED, respondBy: { lt: now } },
          { status: BOOKING_STATUS.AWAITING_PAYMENT, payBy: { lt: now } },
        ],
      },
      include: { partner: { select: { userId: true } } },
      take: 200,
    });
    let expired = 0;
    for (const b of stale) {
      const claimed = await this.prisma.tourismBooking.updateMany({ where: { id: b.id, status: b.status }, data: { status: BOOKING_STATUS.EXPIRED } });
      if (claimed.count === 0) continue;
      expired++;
      if (b.status === BOOKING_STATUS.REQUESTED) {
        await this.notifyUser(b.userId, `Booking request ${b.reference} expired`, `${b.partnerName} did not answer in time, so nothing was booked or charged. Try another stay or other dates.`, '/tourism');
        await this.notifyUser(b.partner?.userId, `Request ${b.reference} expired`, `You did not answer ${b.guestName}'s request for "${b.packageTitle}" in time. The places are free again.`, '/dashboard/tourism/bookings');
      } else {
        await this.notifyUser(b.userId, `Booking ${b.reference} expired`, `The payment for "${b.packageTitle}" was not made in time, so the places were released. You can request it again.`, '/trips', 'PAYMENT');
        await this.notifyUser(b.partner?.userId, `Booking ${b.reference} expired unpaid`, `${b.guestName} did not pay for "${b.packageTitle}" in time. The places are free again.`, '/dashboard/tourism/bookings');
      }
    }
    return expired;
  }

  /** One reminder each before the deadlines: to the partner to answer, to the guest to pay. */
  async sendDeadlineReminders(now = new Date()) {
    let sent = 0;
    const respondSoon = await this.prisma.tourismBooking.findMany({
      where: { status: BOOKING_STATUS.REQUESTED, respondReminderAt: null, respondBy: { gt: now, lte: new Date(now.getTime() + RESPOND_REMINDER_HOURS * 3_600_000) } },
      include: { partner: { select: { userId: true } } },
      take: 200,
    });
    for (const b of respondSoon) {
      const claimed = await this.prisma.tourismBooking.updateMany({ where: { id: b.id, status: b.status, respondReminderAt: null }, data: { respondReminderAt: now } });
      if (claimed.count === 0) continue;
      sent++;
      await this.notifyUser(b.partner?.userId, `Answer request ${b.reference} soon`, `${b.guestName}'s request for "${b.packageTitle}" expires at ${istTime(b.respondBy!)}. Accept or decline it before then.`, '/dashboard/tourism/bookings');
    }
    const paySoon = await this.prisma.tourismBooking.findMany({
      where: { status: BOOKING_STATUS.AWAITING_PAYMENT, payReminderAt: null, payBy: { gt: now, lte: new Date(now.getTime() + PAY_REMINDER_HOURS * 3_600_000) } },
      take: 200,
    });
    for (const b of paySoon) {
      const claimed = await this.prisma.tourismBooking.updateMany({ where: { id: b.id, status: b.status, payReminderAt: null }, data: { payReminderAt: now } });
      if (claimed.count === 0) continue;
      sent++;
      await this.notifyUser(b.userId, `Pay for ${b.reference} by ${istTime(b.payBy!)}`, `Your booking of "${b.packageTitle}" is held until then. Pay ₹${b.totalInr.toLocaleString('en-IN')} to confirm it.`, '/trips', 'PAYMENT');
    }
    return sent;
  }

  /** What the deadline timer runs. */
  async runDeadlines(now = new Date()) {
    const expired = await this.expireStale(now);
    const reminded = await this.sendDeadlineReminders(now);
    return { expired, reminded };
  }

  /** Average rating and count per package and per partner (hidden reviews excluded). */
  private async ratings(packageIds: string[], partnerIds: string[]) {
    const byPackage = new Map<string, RatingSummary>();
    const byPartner = new Map<string, RatingSummary>();
    const toSummary = (g: { _avg: { rating: number | null }; _count: { _all: number } }): RatingSummary => ({
      average: g._avg.rating == null ? null : Math.round(g._avg.rating * 10) / 10,
      count: g._count._all,
    });
    if (packageIds.length) {
      const groups = await this.prisma.tourismReview.groupBy({ by: ['packageId'], where: { packageId: { in: packageIds }, hidden: false }, _avg: { rating: true }, _count: { _all: true } });
      for (const g of groups) if (g.packageId) byPackage.set(g.packageId, toSummary(g));
    }
    if (partnerIds.length) {
      const groups = await this.prisma.tourismReview.groupBy({ by: ['partnerId'], where: { partnerId: { in: partnerIds }, hidden: false }, _avg: { rating: true }, _count: { _all: true } });
      for (const g of groups) if (g.partnerId) byPartner.set(g.partnerId, toSummary(g));
    }
    return { byPackage, byPartner };
  }

  private async audit(actor: TourismActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: actor.role, action, targetType: 'TOURISM', targetId, summary: summary.slice(0, 500) },
    });
  }

  private notifyUser(userId: string | null | undefined, title: string, message: string, href: string, category: 'APPROVAL' | 'PAYMENT' | 'SYSTEM' = 'SYSTEM') {
    if (!userId || !this.notifications) return Promise.resolve();
    return this.notifications.notifyUser({ userId, category, title, message, href }).then(() => undefined);
  }

  private notifyAdmins(title: string, message: string, category: 'APPROVAL' | 'PAYMENT' | 'SYSTEM' = 'APPROVAL') {
    if (!this.notifications) return Promise.resolve();
    // Money matters are handled in the Bookings section; everything else is package review.
    const href = category === 'PAYMENT' ? '/admin/bookings' : '/admin/tourism';
    return this.notifications.notifyAdmins({ category, title, message, href }).then(() => undefined);
  }

  /** Where a package is visible to the public: approved, partner approved and active, not finished yet. */
  private publicWhere(today: Date): Prisma.TourismPackageWhereInput {
    return {
      status: PACKAGE_STATUS.APPROVED,
      availableTo: { gte: addDays(today, 1) },
      partner: { status: 'approved', user: { status: { not: 'SUSPENDED' } } },
    };
  }

  // ================================================================ public

  async listPublicPackages(kind?: string) {
    const today = todayInIndia();
    const rows = await this.prisma.tourismPackage.findMany({
      where: { ...this.publicWhere(today), ...(kind ? { kind } : {}) },
      include: { partner: true },
      orderBy: [{ featured: 'desc' }, { priceInr: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
    const { byPackage, byPartner } = await this.ratings(rows.map((r) => r.id), [...new Set(rows.map((r) => r.partnerId))]);
    const now = new Date();
    const cappedIds = rows.filter((p) => p.totalCapacity != null).map((p) => p.id);
    const usedTotalByPkg = new Map<string, number>();
    if (cappedIds.length > 0) {
      const activeBookings = await this.prisma.tourismBooking.findMany({
        where: { packageId: { in: cappedIds }, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] } },
        select: { packageId: true, status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
      });
      for (const b of activeBookings) {
        if (!b.packageId || (b.status !== BOOKING_STATUS.NO_SHOW && !holdsCapacity(b, now))) continue;
        usedTotalByPkg.set(b.packageId, (usedTotalByPkg.get(b.packageId) ?? 0) + b.units);
      }
    }
    return rows.map((p) =>
      packagePublicView(
        p,
        false,
        byPackage.get(p.id),
        byPartner.get(p.partnerId),
        p.totalCapacity != null ? Math.max(0, p.totalCapacity - (usedTotalByPkg.get(p.id) ?? 0)) : null,
      ),
    );
  }

  /** Fixed lists and the start line, for the website's filters and map. */
  meta() {
    return { startLine: startLineView(), amenities: TOURISM_AMENITIES, documentTypes: PARTNER_DOC_TYPES };
  }

  /** Public reviews, newest first, each with its conversation (oldest message first). Hidden reviews are left out. */
  private visibleReviews(where: Prisma.TourismReviewWhereInput, take = 50) {
    return this.prisma.tourismReview.findMany({
      where: { ...where, hidden: false },
      include: { replies: { orderBy: { createdAt: 'asc' }, take: REVIEW_REPLIES_PER_REVIEW } },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /** A hotel or operator page: the partner, all its live offers (room types first) and its reviews. */
  async getPublicPartner(id: string) {
    const today = todayInIndia();
    const partner = await this.prisma.tourismProfile.findFirst({ where: { id, status: 'approved', user: { status: { not: 'SUSPENDED' } } } });
    if (!partner) throw new NotFoundException('This partner is not listed.');
    const rows = await this.prisma.tourismPackage.findMany({
      where: { ...this.publicWhere(today), partnerId: id },
      include: { partner: true },
      orderBy: [{ kind: 'desc' }, { priceInr: 'asc' }],
      take: 100,
    });
    const { byPackage, byPartner } = await this.ratings(rows.map((r) => r.id), [id]);
    const reviews = await this.visibleReviews({ partnerId: id });
    const order = ['STAY', 'PACKAGE', 'TOUR', 'TRANSPORT', 'OTHER'];
    return {
      partner: partnerPublicView(partner, byPartner.get(id)),
      ownerUserId: partner.userId,
      startLine: startLineView(),
      packages: rows
        .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.priceInr - b.priceInr)
        .map((p) => packagePublicView(p, false, byPackage.get(p.id), byPartner.get(id))),
      reviews: reviews.map((r) => reviewPublicView(r)),
    };
  }

  /** One package with the places left on each bookable date. */
  async getPublicPackage(id: string) {
    const today = todayInIndia();
    const pkg = await this.prisma.tourismPackage.findFirst({ where: { id, ...this.publicWhere(today) }, include: { partner: true } });
    if (!pkg) throw new NotFoundException('This offer is not available.');

    const first = pkg.availableFrom > today ? pkg.availableFrom : addDays(today, 1);
    const last = addDays(pkg.availableTo, 1);
    const end = daysBetween(first, last) > AVAILABILITY_DAYS ? addDays(first, AVAILABILITY_DAYS) : last;
    const now = new Date();
    const holding = await holdingBookings(this.prisma, pkg.id, first, end, now);
    const left = remainingByDay(eachDay(first, end), pkg.capacityPerDay, holding);
    let totalRemaining: number | null = null;
    if (pkg.totalCapacity != null) {
      const allActive = await this.prisma.tourismBooking.findMany({
        where: { packageId: pkg.id, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] } },
        select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
      });
      const usedAll = allActive.filter((b) => b.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(b, now)).reduce((sum, b) => sum + b.units, 0);
      totalRemaining = Math.max(0, pkg.totalCapacity - usedAll);
    }
    const { byPackage, byPartner } = await this.ratings([pkg.id], [pkg.partnerId]);
    const reviews = await this.visibleReviews({ packageId: pkg.id });
    return {
      ...packagePublicView(pkg, true, byPackage.get(pkg.id), byPartner.get(pkg.partnerId), totalRemaining),
      ownerUserId: pkg.partner.userId,
      availability: [...left].map(([date, remaining]) => ({ date, remaining })),
      reviews: reviews.map((r) => reviewPublicView(r)),
      startLine: startLineView(),
    };
  }

  // ================================================================ partner: packages

  private async partnerOf(userId: string) {
    const profile = await this.prisma.tourismProfile.findUnique({ where: { userId } });
    if (!profile) throw new ForbiddenException('Only tourism partners can manage packages.');
    return profile;
  }

  private async ownPackage(userId: string, id: string) {
    const profile = await this.partnerOf(userId);
    const pkg = await this.prisma.tourismPackage.findFirst({ where: { id, partnerId: profile.id } });
    if (!pkg) throw new NotFoundException('Package not found.');
    return { profile, pkg };
  }

  private static inputOf(pkg: TourismPackage): PackageInput {
    return {
      kind: pkg.kind,
      title: pkg.title,
      summary: pkg.summary,
      description: pkg.description,
      includes: pkg.includes,
      amenities: pkg.amenities ?? [],
      priceInr: pkg.priceInr,
      runnerDiscountPct: pkg.runnerDiscountPct,
      capacityPerDay: pkg.capacityPerDay,
      totalCapacity: pkg.totalCapacity ?? null,
      maxGuestsPerUnit: pkg.maxGuestsPerUnit,
      durationNights: pkg.durationNights,
      minNights: pkg.minNights,
      maxNights: pkg.maxNights,
      availableFrom: dayKey(pkg.availableFrom),
      availableTo: dayKey(pkg.availableTo),
      cancellationPolicy: pkg.cancellationPolicy,
      mapsUrl: pkg.mapsUrl ?? null,
    };
  }

  private static clean(input: PackageInput): PackageInput {
    return {
      ...input,
      title: input.title.trim(),
      summary: input.summary.trim(),
      description: input.description.trim(),
      cancellationPolicy: input.cancellationPolicy.trim(),
      mapsUrl: input.mapsUrl?.trim() || null,
      includes: [...new Set(input.includes.map((i) => i.trim()).filter(Boolean))],
      amenities: cleanAmenities(input.amenities),
      // Fields that do not apply to a kind are kept at their defaults so they cannot confuse pricing.
      totalCapacity: input.kind === 'STAY' ? null : (input.totalCapacity ?? null),
      durationNights: input.kind === 'PACKAGE' ? input.durationNights : 0,
      minNights: input.kind === 'STAY' ? input.minNights : 1,
      maxNights: input.kind === 'STAY' ? input.maxNights : 1,
      maxGuestsPerUnit: input.kind === 'STAY' ? input.maxGuestsPerUnit : 1,
    };
  }

  /**
   * Rejects a save made from an out-of-date screen: `version` is the updatedAt the editor loaded, and someone
   * (the partner, another staff member, a review) saved the row after that. Callers without a version skip this.
   */
  private static assertVersion(current: Date, version: string | undefined, what: 'package' | 'booking' = 'package') {
    if (version === undefined) return;
    if (Date.parse(version) !== current.getTime()) {
      throw new ConflictException(`This ${what} was changed by someone else after you opened it. Reload to see the latest version, then try again.`);
    }
  }

  /** Writes a package only if nobody saved it since `pkg` was read (compare-and-set on updatedAt). */
  private static async writePackage(db: Prisma.TransactionClient, pkg: TourismPackage, data: Prisma.TourismPackageUpdateManyMutationInput) {
    const res = await db.tourismPackage.updateMany({ where: { id: pkg.id, updatedAt: pkg.updatedAt }, data });
    if (res.count === 0) throw new ConflictException(STALE_PACKAGE);
    const fresh = await db.tourismPackage.findUnique({ where: { id: pkg.id } });
    if (!fresh) throw new NotFoundException('Package not found.');
    return fresh;
  }

  /**
   * A package edit must not strand guests who already booked. Fewer rooms/places than paid or accepted guests hold
   * on some day, or dates that leave an open booking outside the new window, are refused with the clashing bookings.
   * Must run inside a transaction that holds the package lock.
   */
  private static async assertFitsBookings(tx: Prisma.TransactionClient, pkg: TourismPackage, next: PackageInput) {
    const from = parseDay(next.availableFrom)!;
    const to = parseDay(next.availableTo)!;
    const lowered = next.capacityPerDay < pkg.capacityPerDay;
    const totalSetOrLowered =
      next.totalCapacity != null && (pkg.totalCapacity == null || next.totalCapacity < pkg.totalCapacity);
    const narrowed = from > pkg.availableFrom || to < pkg.availableTo;
    if (!lowered && !narrowed && !totalSetOrLowered) return;

    const now = new Date();
    const today = todayInIndia();
    const rows = await tx.tourismBooking.findMany({
      where: { packageId: pkg.id, status: { in: [...OPEN_STATUSES, BOOKING_STATUS.CHECKED_IN] }, endDate: { gt: today } },
      select: { reference: true, status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
    });
    const open = rows.filter((b) => holdsCapacity(b, now));

    if (narrowed) {
      const outside = open.filter((b) => {
        const days = eachDay(b.startDate > today ? b.startDate : today, b.endDate);
        return days.some((d) => d < from || d > to);
      });
      if (outside.length) {
        throw new ConflictException(
          `These bookings fall outside the new dates: ${TourismService.refs(outside)}. Keep the dates that cover them, or cancel those bookings first.`,
        );
      }
    }
    if (lowered) {
      const committed = open.filter((b) => holdsCapacity(b, now, true));
      if (committed.length) {
        const last = committed.reduce((m, b) => (b.endDate > m ? b.endDate : m), today);
        const over = eachDay(today, last).find((d) => committed.reduce((n, b) => (b.startDate <= d && d < b.endDate ? n + b.units : n), 0) > next.capacityPerDay);
        const full = over ? dayKey(over) : null;
        if (full) {
          const clash = committed.filter((b) => dayKey(b.startDate) <= full && full < dayKey(b.endDate));
          throw new ConflictException(
            `Guests already hold more than ${next.capacityPerDay} on ${full} (${TourismService.refs(clash)}). Keep at least that many, or cancel bookings first.`,
          );
        }
      }
    }
    if (totalSetOrLowered && next.totalCapacity != null) {
      const allOpen = await tx.tourismBooking.findMany({
        where: { packageId: pkg.id, status: { in: [...OPEN_STATUSES, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] } },
        select: { reference: true, status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
      });
      const activeTotal = allOpen.filter((b) => b.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(b, now));
      const usedTotal = activeTotal.reduce((sum, b) => sum + b.units, 0);
      if (usedTotal > next.totalCapacity) {
        throw new ConflictException(
          `Guests already hold ${usedTotal} slot${usedTotal === 1 ? '' : 's'} across active bookings (${TourismService.refs(activeTotal)}). Set Total slots to at least ${usedTotal}, or cancel bookings first.`,
        );
      }
    }
  }

  private static refs(rows: { reference: string }[]) {
    const shown = rows.slice(0, 5).map((b) => b.reference).join(', ');
    return rows.length > 5 ? `${shown} and ${rows.length - 5} more` : shown;
  }

  /** One partner cannot list the same thing twice: same kind and same title (ignoring case and spaces). */
  private async assertNotDuplicate(partnerId: string, input: PackageInput, exceptId?: string) {
    const same = await this.prisma.tourismPackage.findFirst({
      where: {
        partnerId,
        kind: input.kind,
        title: { equals: input.title, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (same) throw new ConflictException(`You already have a package called "${input.title}". Edit that one instead, or use a different title.`);
  }

  private static dataOf(input: PackageInput) {
    return { ...input, availableFrom: parseDay(input.availableFrom)!, availableTo: parseDay(input.availableTo)! };
  }

  private async bookingCounts(packageIds: string[]) {
    if (!packageIds.length) return new Map<string, Record<string, number>>();
    const groups = await this.prisma.tourismBooking.groupBy({ by: ['packageId', 'status'], where: { packageId: { in: packageIds } }, _count: { _all: true } });
    const out = new Map<string, Record<string, number>>();
    for (const g of groups) {
      if (!g.packageId) continue;
      const rec = out.get(g.packageId) ?? {};
      rec[g.status] = g._count._all;
      out.set(g.packageId, rec);
    }
    return out;
  }

  async listPartnerPackages(userId: string) {
    const profile = await this.partnerOf(userId);
    const rows = await this.prisma.tourismPackage.findMany({ where: { partnerId: profile.id }, orderBy: { createdAt: 'desc' } });
    const counts = await this.bookingCounts(rows.map((r) => r.id));
    return {
      partnerStatus: profile.status,
      packages: rows.map((r) => packageOwnerView(r, counts.get(r.id))),
    };
  }

  async createPackage(userId: string, dto: CreateTourismPackageDto) {
    const profile = await this.partnerOf(userId);
    const input = TourismService.clean(dto as PackageInput);
    const mapsProblem = googleMapsUrlProblem(input.mapsUrl, { required: true });
    if (mapsProblem) throw new BadRequestException(mapsProblem);
    const problem = packageProblem(input);
    if (problem) throw new BadRequestException(problem);
    const count = await this.prisma.tourismPackage.count({ where: { partnerId: profile.id } });
    if (count >= 50) throw new BadRequestException('You can have at most 50 packages. Delete old drafts first.');
    await this.assertNotDuplicate(profile.id, input);
    const created = await this.prisma.tourismPackage.create({ data: { partnerId: profile.id, status: PACKAGE_STATUS.DRAFT, ...TourismService.dataOf(input) } });
    return packageOwnerView(created);
  }

  /**
   * Edits a package. Only price or Google Maps link changes on a live package send it back to staff review;
   * all other changes go live immediately. Existing bookings keep their own snapshot.
   */
  async updatePackage(userId: string, id: string, dto: UpdateTourismPackageDto) {
    const { profile, pkg } = await this.ownPackage(userId, id);
    const { version, ...fields } = dto;
    TourismService.assertVersion(pkg.updatedAt, version);
    const before = TourismService.inputOf(pkg);
    const merged = TourismService.clean({ ...before, ...(fields as Partial<PackageInput>) });
    const problem = packageProblem(merged);
    if (problem) throw new BadRequestException(problem);
    if (merged.title.toLowerCase() !== before.title.toLowerCase() || merged.kind !== before.kind) {
      await this.assertNotDuplicate(profile.id, merged, id);
    }

    const changed = REVIEWED_FIELDS.some((f) => JSON.stringify(merged[f]) !== JSON.stringify(before[f]));
    const backToReview = changed && pkg.status === PACKAGE_STATUS.APPROVED;
    const updated = await this.prisma.$transaction(async (tx) => {
      await lockPackage(tx, id);
      await TourismService.assertFitsBookings(tx, pkg, merged);
      return TourismService.writePackage(tx, pkg, {
        ...TourismService.dataOf(merged),
        ...(backToReview ? { status: PACKAGE_STATUS.PENDING, submittedAt: new Date(), adminNote: null, featured: false } : {}),
      });
    });
    if (backToReview) {
      await this.notifyAdmins(`Tourism package changed: ${updated.title}`, `${profile.businessName} changed the price or Google Maps link on a live package; it is hidden until you approve it again.`);
    }
    return packageOwnerView(updated);
  }

  async submitPackage(userId: string, id: string) {
    const { profile, pkg } = await this.ownPackage(userId, id);
    if (profile.status !== 'approved') throw new BadRequestException('Your partner account must be approved before you can publish packages.');
    if (pkg.status === PACKAGE_STATUS.PENDING) return packageOwnerView(pkg);
    if (pkg.status === PACKAGE_STATUS.APPROVED) throw new ConflictException('This package is already live.');
    const problem = packageProblem(TourismService.inputOf(pkg));
    if (problem) throw new BadRequestException(problem);
    if (pkg.availableTo <= todayInIndia()) throw new BadRequestException('The availability dates are in the past. Update them before submitting.');

    const updated = await this.prisma.tourismPackage.update({
      where: { id },
      data: { status: PACKAGE_STATUS.PENDING, submittedAt: new Date() },
    });
    await this.notifyAdmins(`Tourism package to review: ${updated.title}`, `${profile.businessName} submitted a package for review.`);
    return packageOwnerView(updated);
  }

  /** Takes a package off the website (back to draft). Existing bookings are not affected. */
  async withdrawPackage(userId: string, id: string) {
    const { pkg } = await this.ownPackage(userId, id);
    if (pkg.status !== PACKAGE_STATUS.PENDING && pkg.status !== PACKAGE_STATUS.APPROVED) {
      throw new BadRequestException('Only a live or pending package can be withdrawn.');
    }
    const updated = await this.prisma.tourismPackage.update({ where: { id }, data: { status: PACKAGE_STATUS.DRAFT, featured: false } });
    return packageOwnerView(updated);
  }

  async deletePackage(userId: string, id: string) {
    const { pkg } = await this.ownPackage(userId, id);
    const bookings = await this.prisma.tourismBooking.count({ where: { packageId: id } });
    if (bookings > 0) throw new ConflictException('This package has bookings, so it cannot be deleted. Withdraw it instead.');
    await this.prisma.tourismPackage.delete({ where: { id } });
    if (pkg.imageKey) await this.storage.delete('public', pkg.imageKey);
    return { success: true };
  }

  async setPackagePhoto(userId: string, id: string, file: { buffer?: Buffer } | undefined) {
    const { pkg } = await this.ownPackage(userId, id);
    if (!this.storage.configured) throw new ServiceUnavailableException('Photo upload is not set up yet. Please try again later.');
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException('Choose a photo to upload.');
    if (file.buffer.length > MAX_PACKAGE_PHOTO_BYTES) throw new BadRequestException('The photo must be 3 MB or smaller.');
    const image = detectImage(file.buffer);
    if (!image) throw new BadRequestException('Use a JPEG, PNG or WebP photo.');

    const key = `tourism/${pkg.partnerId}/${randomUUID()}.${image.ext}`;
    await this.storage.put('public', key, file.buffer, image.contentType);
    try {
      await this.prisma.tourismPackage.update({ where: { id }, data: { imageKey: key } });
    } catch (e) {
      await this.storage.delete('public', key);
      throw e;
    }
    if (pkg.imageKey) await this.storage.delete('public', pkg.imageKey);
    return { imageUrl: publicFileUrl(key), backToReview: false };
  }

  async removePackagePhoto(userId: string, id: string) {
    const { pkg } = await this.ownPackage(userId, id);
    if (pkg.imageKey) {
      await this.prisma.tourismPackage.update({ where: { id }, data: { imageKey: null } });
      await this.storage.delete('public', pkg.imageKey);
    }
    return { imageUrl: null, backToReview: false };
  }

  // ================================================================ guest: bookings

  private async newReference(tx: Prisma.TransactionClient): Promise<string> {
    for (let i = 0; i < 8; i++) {
      const ref = `RMT-${Array.from({ length: 6 }, () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)]).join('')}`;
      if (!(await tx.tourismBooking.findUnique({ where: { reference: ref }, select: { id: true } }))) return ref;
    }
    throw new ConflictException('Please try again.');
  }

  /** Runners with a paid race registration get the runner discount. */
  private async isPaidRunner(userId: string) {
    return Boolean(await this.prisma.runnerRegistration.findFirst({ where: { userId, paymentStatus: 'CONFIRMED' }, select: { id: true } }));
  }

  /** A guest asks to book. Nothing is charged yet: the partner accepts first, then the guest pays. */
  async createBooking(userId: string, dto: CreateTourismBookingDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found.');
    const phone = normalizeMobile(dto.guestPhone);
    if (!phone) throw new BadRequestException('Enter a valid 10-digit mobile number.');
    if (!user.email) throw new BadRequestException('Add an email address to your account before booking.');

    const today = todayInIndia();
    const pkg = await this.prisma.tourismPackage.findFirst({ where: { id: dto.packageId, ...this.publicWhere(today) }, include: { partner: true } });
    if (!pkg) throw new NotFoundException('This offer is not available.');
    if (pkg.partner.userId === userId) throw new BadRequestException('You cannot book your own package.');

    const quoted = quoteBooking(pkg, dto, { isRunner: await this.isPaidRunner(userId), today });
    if ('error' in quoted) throw new BadRequestException(quoted.error);
    const q = quoted.quote;

    const now = new Date();
    const respondBy = new Date(Math.min(now.getTime() + RESPOND_HOURS * 3_600_000, istInstant(q.startDate).getTime()));
    const booking = await this.prisma.$transaction(async (tx) => {
      // Lock order is always guest, then package. The guest lock makes the open-request limit hold for parallel requests.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const open = await tx.tourismBooking.findMany({
        where: { userId, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT] } },
        select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
      });
      if (open.filter((b) => holdsCapacity(b, now)).length >= MAX_OPEN_REQUESTS_PER_GUEST) {
        throw new BadRequestException(`You already have ${MAX_OPEN_REQUESTS_PER_GUEST} open requests. Wait for answers or cancel one first.`);
      }
      await lockPackage(tx, pkg.id);
      // The partner or staff may have saved the package since the guest's quote: book only what is live right now.
      const current = await tx.tourismPackage.findFirst({ where: { id: pkg.id, ...this.publicWhere(today) }, select: { updatedAt: true } });
      if (!current) throw new NotFoundException('This offer is not available.');
      if (current.updatedAt.getTime() !== pkg.updatedAt.getTime()) {
        throw new ConflictException('This offer was just updated by the partner or the organisers. Reload the page to see the latest price and dates.');
      }
      const samePackage = await tx.tourismBooking.findMany({
        where: {
          userId,
          packageId: pkg.id,
          status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN] },
        },
        select: { reference: true, status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
        orderBy: { createdAt: 'desc' },
      });
      const existing = samePackage.find(
        (b) => b.status === BOOKING_STATUS.CONFIRMED || b.status === BOOKING_STATUS.CHECKED_IN || holdsCapacity(b, now),
      );
      if (existing) {
        throw new ConflictException(
          `You already have an active booking (${existing.reference}) for this package. Manage or cancel it in My bookings before booking it again.`,
        );
      }
      if (pkg.totalCapacity != null) {
        const allActive = await tx.tourismBooking.findMany({
          where: { packageId: pkg.id, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] } },
          select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
        });
        const usedTotal = allActive.filter((b) => b.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(b, now)).reduce((sum, b) => sum + b.units, 0);
        const freeTotal = Math.max(0, pkg.totalCapacity - usedTotal);
        if (q.units > freeTotal) {
          throw new ConflictException(
            freeTotal === 0
              ? 'This package is sold out — no slots left.'
              : `Only ${freeTotal} slot${freeTotal === 1 ? '' : 's'} left in total for this package.`,
          );
        }
      }
      const holding = await holdingBookings(tx, pkg.id, q.startDate, q.endDate, now);
      const full = firstFullDay(q.days, pkg.capacityPerDay, holding, q.units);
      if (full) throw new ConflictException(`Not enough ${pkg.kind === 'STAY' ? 'rooms' : 'places'} left on ${full}. Try other dates or fewer ${pkg.kind === 'STAY' ? 'rooms' : 'places'}.`);
      return tx.tourismBooking.create({
        data: {
          reference: await this.newReference(tx),
          packageId: pkg.id,
          partnerId: pkg.partnerId,
          userId,
          kind: pkg.kind,
          packageTitle: pkg.title,
          partnerName: pkg.partner.businessName,
          startDate: q.startDate,
          endDate: q.endDate,
          nights: q.nights,
          units: q.units,
          guests: q.guests,
          unitPriceInr: q.unitPriceInr,
          discountPct: q.discountPct,
          totalInr: q.totalInr,
          guestName: dto.guestName.trim(),
          guestPhone: phone,
          guestEmail: user.email!,
          specialRequests: dto.specialRequests?.trim() || null,
          status: BOOKING_STATUS.REQUESTED,
          respondBy,
        },
      });
    });

    await this.notifyUser(
      pkg.partner.userId,
      `New booking request ${booking.reference}`,
      `${booking.guestName} asked for "${booking.packageTitle}" from ${dayKey(booking.startDate)} (${booking.units} ${pkg.kind === 'STAY' ? 'room' : 'place'}${booking.units === 1 ? '' : 's'}). Please accept or decline.`,
      '/dashboard/tourism/bookings',
    );
    return bookingGuestView(booking);
  }

  async listMyBookings(userId: string) {
    await this.expireStale();
    const rows = await this.prisma.tourismBooking.findMany({
      where: { userId },
      include: {
        partner: { include: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } } },
        package: { select: { cancellationPolicy: true, imageKey: true, mapsUrl: true } },
        orders: true,
        review: { include: { replies: { orderBy: { createdAt: 'asc' } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const today = todayInIndia();
    return rows.map((b) => bookingGuestView(b, today));
  }

  /** One of my bookings, with what the voucher and the payment receipt need. */
  async getMyBooking(userId: string, id: string) {
    await this.expireStale();
    const b = await this.prisma.tourismBooking.findFirst({
      where: { id, userId },
      include: {
        partner: { include: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } } },
        package: { select: { cancellationPolicy: true, imageKey: true, mapsUrl: true } },
        orders: true,
        review: { include: { replies: { orderBy: { createdAt: 'asc' } } } },
      },
    });
    if (!b) throw new NotFoundException('Booking not found.');
    return bookingGuestView(b);
  }

  /**
   * The guest cancels. Unpaid bookings simply close. A paid booking can be cancelled until the day before it starts;
   * the refund follows the package's cancellation policy and is made by the organisers.
   */
  async cancelMyBooking(userId: string, id: string, reason?: string) {
    await this.expireStale();
    const b = await this.prisma.tourismBooking.findFirst({ where: { id, userId }, include: { partner: { select: { userId: true } } } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (!OPEN_STATUSES.includes(b.status)) throw new BadRequestException('This booking can no longer be cancelled.');
    if (b.status === BOOKING_STATUS.CONFIRMED && b.startDate <= todayInIndia()) {
      throw new BadRequestException('A booking cannot be cancelled online on or after its start date. Please contact the partner or the helpdesk.');
    }
    const paid = b.status === BOOKING_STATUS.CONFIRMED;
    await this.cancel(b, 'GUEST', reason?.trim() || 'Cancelled by the guest.', paid);
    await this.notifyUser(b.partner?.userId, `Booking ${b.reference} cancelled`, `The guest cancelled "${b.packageTitle}" from ${dayKey(b.startDate)}.`, '/dashboard/tourism/bookings');
    if (paid) {
      await this.notifyAdmins(`Refund to review: ${b.reference}`, `${b.guestName} cancelled a paid booking (₹${b.totalInr.toLocaleString('en-IN')}). Refund it as per the package's cancellation policy.`, 'PAYMENT');
    }
    return { success: true, refundDue: paid };
  }

  /** Shared cancellation: closes the booking and, when it was paid, marks its payment for refund. */
  private async cancel(b: TourismBooking, by: 'GUEST' | 'PARTNER' | 'ADMIN', reason: string, refund: boolean) {
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.tourismBooking.updateMany({
        where: { id: b.id, status: b.status },
        data: {
          status: BOOKING_STATUS.CANCELLED,
          cancelledAt: new Date(),
          cancelledBy: by,
          cancelReason: reason.slice(0, 500),
          ...(refund ? { refundStatus: REFUND_STATUS.DUE } : {}),
        },
      });
      if (moved.count === 0) throw new ConflictException('This booking changed meanwhile. Refresh and try again.');
      if (refund) {
        await tx.tourismBookingOrder.updateMany({
          where: { bookingId: b.id, status: ORDER_STATUS.PAID },
          data: { status: ORDER_STATUS.REFUND_DUE, failureReason: `Booking cancelled (${by.toLowerCase()}): ${reason}`.slice(0, 300) },
        });
      }
    });
  }

  // ================================================================ partner: bookings

  async listPartnerBookings(userId: string) {
    const profile = await this.partnerOf(userId);
    await this.expireStale();
    const rows = await this.prisma.tourismBooking.findMany({
      where: { partnerId: profile.id },
      include: { orders: true },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      take: 500,
    });
    return rows.map((b) => bookingPartnerView(b));
  }

  private async partnerBooking(userId: string, id: string) {
    const profile = await this.partnerOf(userId);
    const b = await this.prisma.tourismBooking.findFirst({ where: { id, partnerId: profile.id } });
    if (!b) throw new NotFoundException('Booking not found.');
    return { profile, b };
  }

  /** The partner accepts: the places are committed and the guest has PAY_HOURS to pay. */
  async acceptBooking(userId: string, id: string, note?: string) {
    const { b } = await this.partnerBooking(userId, id);
    const now = new Date();
    if (b.status !== BOOKING_STATUS.REQUESTED || (b.respondBy && b.respondBy <= now)) {
      throw new BadRequestException(b.status === BOOKING_STATUS.REQUESTED ? 'The time to answer this request has passed.' : 'This request is no longer waiting for you.');
    }
    const free = b.totalInr < 1;
    const payBy = new Date(Math.min(now.getTime() + PAY_HOURS * 3_600_000, istInstant(b.startDate, 12).getTime()));

    await this.prisma.$transaction(async (tx) => {
      if (b.packageId) {
        await lockPackage(tx, b.packageId);
        const pkg = await tx.tourismPackage.findUnique({ where: { id: b.packageId }, select: { capacityPerDay: true, totalCapacity: true } });
        const holding = await holdingBookings(tx, b.packageId, b.startDate, b.endDate, now, { committedOnly: true, excludeId: b.id });
        const full = pkg ? firstFullDay(eachDay(b.startDate, b.endDate), pkg.capacityPerDay, holding, b.units) : null;
        if (full) throw new ConflictException(`You no longer have enough capacity on ${full}. Decline this request or raise your capacity first.`);
        if (pkg && pkg.totalCapacity != null) {
          const allActive = await tx.tourismBooking.findMany({
            where: {
              packageId: b.packageId,
              id: { not: b.id },
              status: { in: [BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] },
            },
            select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
          });
          const usedTotal = allActive.filter((x) => x.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(x, now)).reduce((sum, x) => sum + x.units, 0);
          if (usedTotal + b.units > pkg.totalCapacity) {
            throw new ConflictException(`Accepting this request would exceed the total slots limit (${pkg.totalCapacity}). Decline this request or raise Total slots first.`);
          }
        }
      }
      const moved = await tx.tourismBooking.updateMany({
        where: { id: b.id, status: BOOKING_STATUS.REQUESTED },
        data: free
          ? { status: BOOKING_STATUS.CONFIRMED, acceptedAt: now, paidAt: now, partnerNote: note?.trim() || null }
          : { status: BOOKING_STATUS.AWAITING_PAYMENT, acceptedAt: now, payBy, partnerNote: note?.trim() || null },
      });
      if (moved.count === 0) throw new ConflictException('This request changed meanwhile. Refresh and try again.');
    });

    await this.notifyUser(
      b.userId,
      free ? `Booking ${b.reference} confirmed` : `Booking ${b.reference} accepted: pay to confirm`,
      free
        ? `${b.partnerName} confirmed "${b.packageTitle}".`
        : `${b.partnerName} accepted "${b.packageTitle}". Pay ₹${b.totalInr.toLocaleString('en-IN')} by ${payBy.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} to confirm it.`,
      '/trips',
      'PAYMENT',
    );
    return { success: true };
  }

  async declineBooking(userId: string, id: string, reason: string) {
    reason = requireReason(reason);
    const { b } = await this.partnerBooking(userId, id);
    if (b.status !== BOOKING_STATUS.REQUESTED && b.status !== BOOKING_STATUS.AWAITING_PAYMENT) {
      throw new BadRequestException('Only requests that are not paid yet can be declined.');
    }
    const moved = await this.prisma.tourismBooking.updateMany({
      where: { id: b.id, status: b.status },
      data: { status: BOOKING_STATUS.DECLINED, partnerNote: reason.trim().slice(0, 500) },
    });
    if (moved.count === 0) throw new ConflictException('This booking changed meanwhile. Refresh and try again.');
    await this.notifyUser(b.userId, `Booking ${b.reference} declined`, `${b.partnerName} could not take "${b.packageTitle}": ${reason.trim()}`, '/trips');
    return { success: true };
  }

  async markArrival(userId: string, id: string, outcome: 'CHECKED_IN' | 'NO_SHOW') {
    const { b } = await this.partnerBooking(userId, id);
    if (b.status !== BOOKING_STATUS.CONFIRMED) throw new BadRequestException('Only confirmed bookings can be checked in or marked as no-show.');
    if (b.startDate > todayInIndia()) throw new BadRequestException('You can do this from the start date of the booking.');
    const moved = await this.prisma.tourismBooking.updateMany({ where: { id: b.id, status: BOOKING_STATUS.CONFIRMED }, data: { status: outcome } });
    if (moved.count === 0) throw new ConflictException('This booking changed meanwhile. Refresh and try again.');
    if (outcome === BOOKING_STATUS.NO_SHOW) {
      await Promise.all([
        this.notifyUser(
          b.userId,
          `Booking ${b.reference} marked as no-show`,
          `${b.partnerName} recorded that you did not arrive for "${b.packageTitle}". If this is wrong, use "Report a problem" on your booking to alert the organisers.`,
          '/dashboard/bookings',
        ),
        this.notifications?.notifyAdmins({
          category: 'SYSTEM',
          title: `No-show reported: ${b.reference}`,
          message: `${b.partnerName} marked ${b.guestName}'s booking (${b.reference}, "${b.packageTitle}", ₹${b.totalInr.toLocaleString('en-IN')}) as no-show. Review if disputed by the guest.`,
          href: '/admin/tourism',
        }),
      ]);
    }
    return { success: true };
  }

  /** The partner cannot host a paid booking after all: it is cancelled and the guest is refunded in full. */
  async partnerCancelBooking(userId: string, id: string, reason: string) {
    reason = requireReason(reason);
    const { b } = await this.partnerBooking(userId, id);
    if (b.status !== BOOKING_STATUS.CONFIRMED) throw new BadRequestException('Only confirmed bookings can be cancelled here. Decline unpaid requests instead.');
    await this.cancel(b, 'PARTNER', reason.trim(), true);
    await this.notifyUser(b.userId, `Booking ${b.reference} cancelled by ${b.partnerName}`, `${reason.trim()} You will receive a full refund.`, '/trips', 'PAYMENT');
    await this.notifyAdmins(`Refund needed: ${b.reference}`, `${b.partnerName} cancelled a paid booking of ${b.guestName}. Refund ₹${b.totalInr.toLocaleString('en-IN')} in full.`, 'PAYMENT');
    return { success: true };
  }

  // ================================================================ staff

  async adminListPackages() {
    const rows = await this.prisma.tourismPackage.findMany({
      include: { partner: { include: { user: { select: { firstName: true, lastName: true, email: true, phone: true, status: true } } } } },
      orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    const counts = await this.bookingCounts(rows.map((r) => r.id));
    return rows.map((r) => ({
      ...packageOwnerView(r, counts.get(r.id)),
      partner: {
        id: r.partner.id,
        businessName: r.partner.businessName,
        serviceType: r.partner.serviceType,
        location: r.partner.location,
        status: r.partner.status,
        contactName: r.partner.user ? displayName(r.partner.user) : null,
        contactEmail: r.partner.user?.email ?? null,
        contactPhone: r.partner.user?.phone ?? null,
        accountSuspended: r.partner.user?.status === 'SUSPENDED',
      },
    }));
  }

  async reviewPackage(actor: TourismActor, id: string, decision: PackageDecision, note?: string, version?: string) {
    const pkg = await this.prisma.tourismPackage.findUnique({ where: { id }, include: { partner: true } });
    if (!pkg) throw new NotFoundException('Package not found.');
    // Approving must approve exactly what staff looked at, not a newer edit the partner saved meanwhile.
    TourismService.assertVersion(pkg.updatedAt, version);
    const reason = note?.trim() || null;

    let status: string;
    if (decision === 'approve') {
      if (
        pkg.status !== PACKAGE_STATUS.DRAFT &&
        pkg.status !== PACKAGE_STATUS.PENDING &&
        pkg.status !== PACKAGE_STATUS.HIDDEN &&
        pkg.status !== PACKAGE_STATUS.REJECTED
      ) {
        throw new BadRequestException('Only draft, pending, hidden, or rejected packages can be approved.');
      }
      if (pkg.partner.status !== 'approved') throw new BadRequestException('Approve the tourism partner first.');
      status = PACKAGE_STATUS.APPROVED;
    } else {
      if (!reason) throw new BadRequestException('Tell the partner why (it is shown to them).');
      if (decision === 'reject' && pkg.status !== PACKAGE_STATUS.PENDING && pkg.status !== PACKAGE_STATUS.DRAFT) {
        throw new BadRequestException('Only draft or pending packages can be rejected.');
      }
      if (decision === 'hide' && pkg.status !== PACKAGE_STATUS.APPROVED) throw new BadRequestException('Only live packages can be hidden.');
      status = decision === 'reject' ? PACKAGE_STATUS.REJECTED : PACKAGE_STATUS.HIDDEN;
    }

    const updated = await this.prisma.$transaction((tx) =>
      TourismService.writePackage(tx, pkg, {
        status,
        adminNote: reason,
        reviewedAt: new Date(),
        reviewedById: actor.id,
        ...(status === PACKAGE_STATUS.APPROVED ? {} : { featured: false }),
      }),
    );
    await this.audit(actor, `TOURISM_PACKAGE_${status}`, `${status} tourism package "${pkg.title}" of ${pkg.partner.businessName}${reason ? `: ${reason}` : ''}`, id);
    const words = status === PACKAGE_STATUS.APPROVED ? 'is now live on the website' : status === PACKAGE_STATUS.REJECTED ? 'was not approved' : 'was taken off the website';
    await this.notifyUser(pkg.partner.userId, `Package ${words}: ${pkg.title}`, reason ?? 'Guests can now find and book it on the Tourism page.', '/dashboard/tourism/packages', 'APPROVAL');
    return packageOwnerView(updated);
  }

  async featurePackage(actor: TourismActor, id: string, featured: boolean) {
    const pkg = await this.prisma.tourismPackage.findUnique({ where: { id } });
    if (!pkg) throw new NotFoundException('Package not found.');
    if (featured && pkg.status !== PACKAGE_STATUS.APPROVED) throw new BadRequestException('Only live packages can be featured.');
    const updated = await this.prisma.tourismPackage.update({ where: { id }, data: { featured } });
    await this.audit(actor, featured ? 'TOURISM_PACKAGE_FEATURED' : 'TOURISM_PACKAGE_UNFEATURED', `${featured ? 'Featured' : 'Unfeatured'} "${pkg.title}"`, id);
    return packageOwnerView(updated);
  }

  async adminDeletePackage(actor: TourismActor, id: string) {
    const pkg = await this.prisma.tourismPackage.findUnique({
      where: { id },
      include: { partner: { select: { businessName: true, userId: true } } },
    });
    if (!pkg) throw new NotFoundException('Package not found.');
    const activeBookings = await this.prisma.tourismBooking.count({
      where: { packageId: id, status: { in: ['REQUESTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] } },
    });
    if (activeBookings > 0) {
      throw new ConflictException('Cancel active bookings before deleting this package.');
    }
    await this.prisma.tourismPackage.delete({ where: { id } });
    if (pkg.imageKey) await this.storage.delete('public', pkg.imageKey);
    await this.audit(actor, 'DELETE_TOURISM_PACKAGE', `Deleted package "${pkg.title}" (${pkg.partner.businessName})`, id);
    await this.notifyUser(pkg.partner.userId, `Package removed: ${pkg.title}`, 'The organisers removed this package from your account. Contact them if you have questions.', '/dashboard/tourism/packages', 'APPROVAL');
    return { success: true };
  }

  async adminListBookings() {
    await this.expireStale();
    const rows = await this.prisma.tourismBooking.findMany({ include: { orders: true }, orderBy: { createdAt: 'desc' }, take: 1000 });
    return rows.map((b) => bookingAdminView(b));
  }

  async adminCancelBooking(actor: TourismActor, id: string, reason: string) {
    reason = requireReason(reason);
    await this.expireStale();
    const b = await this.prisma.tourismBooking.findUnique({ where: { id }, include: { partner: { select: { userId: true } } } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (!OPEN_STATUSES.includes(b.status) && b.status !== BOOKING_STATUS.CHECKED_IN) throw new BadRequestException('This booking is already closed.');
    const paid = b.status === BOOKING_STATUS.CONFIRMED || b.status === BOOKING_STATUS.CHECKED_IN;
    await this.cancel(b, 'ADMIN', reason.trim(), paid);
    await this.audit(actor, 'TOURISM_BOOKING_CANCELLED', `Cancelled booking ${b.reference} (${b.packageTitle})${paid ? ', refund due' : ''}: ${reason.trim()}`, id);
    const msg = `The organisers cancelled "${b.packageTitle}" (${b.reference}): ${reason.trim()}`;
    await this.notifyUser(b.userId, `Booking ${b.reference} cancelled`, paid ? `${msg} You will be refunded.` : msg, '/trips');
    await this.notifyUser(b.partner?.userId, `Booking ${b.reference} cancelled`, msg, '/dashboard/tourism/bookings');
    return { success: true, refundDue: paid };
  }

  /** Records a refund staff made in the Razorpay dashboard (this app never moves money by itself). */
  async markRefunded(actor: TourismActor, id: string, dto: MarkTourismRefundedDto) {
    const b = await this.prisma.tourismBooking.findUnique({ where: { id }, include: { orders: true } });
    if (!b) throw new NotFoundException('Booking not found.');
    const due = b.orders.filter((o) => o.status === ORDER_STATUS.REFUND_DUE);
    if (b.refundStatus !== REFUND_STATUS.DUE && due.length === 0) throw new BadRequestException('There is no refund due on this booking.');
    const reference = dto.reference.trim();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.tourismBooking.update({ where: { id }, data: { refundStatus: REFUND_STATUS.REFUNDED } });
      for (const o of due) {
        await tx.tourismBookingOrder.update({
          where: { id: o.id },
          data: { status: ORDER_STATUS.REFUNDED, refundedAt: now, refundReference: reference, refundNote: dto.note?.trim() || null },
        });
        if (o.providerPaymentId) {
          await tx.paymentTransaction.updateMany({
            where: { referenceCode: o.providerPaymentId },
            data: { status: 'REFUNDED', notes: `Tourism booking ${b.reference} refunded (${reference})`.slice(0, 300) },
          });
        }
      }
    });
    await this.audit(actor, 'TOURISM_BOOKING_REFUNDED', `Marked booking ${b.reference} refunded (${reference})`, id);
    await this.notifyUser(b.userId, `Refund sent for ${b.reference}`, `Your refund for "${b.packageTitle}" was sent (ref ${reference}). Banks take 5–7 working days.`, '/trips', 'PAYMENT');
    return { success: true };
  }

  // ================================================================ staff corrections

  /**
   * Staff fix a package (price, dates, wording...). Unlike a partner edit this does not send a live package back to
   * review: staff are the reviewers. Existing bookings keep their snapshot. The partner is told what changed and why.
   */
  async adminUpdatePackage(actor: TourismActor, id: string, dto: AdminUpdateTourismPackageDto) {
    const reason = requireReason(dto.reason);
    const pkg = await this.prisma.tourismPackage.findUnique({ where: { id }, include: { partner: { select: { userId: true, businessName: true } } } });
    if (!pkg) throw new NotFoundException('Package not found.');
    const { reason: _reason, version, ...fields } = dto;
    void _reason;
    TourismService.assertVersion(pkg.updatedAt, version);
    const before = TourismService.inputOf(pkg);
    const merged = TourismService.clean({ ...before, ...(fields as Partial<PackageInput>), capacityPerDay: fields.capacityPerDay ?? pkg.capacityPerDay });
    const problem = packageProblem(merged);
    if (problem) throw new BadRequestException(problem);
    const changed = (Object.keys(merged) as (keyof PackageInput)[]).filter((k) => JSON.stringify(merged[k]) !== JSON.stringify(before[k]));
    if (!changed.length) throw new BadRequestException('Nothing changed.');

    if (merged.title.toLowerCase() !== before.title.toLowerCase() || merged.kind !== before.kind) {
      await this.assertNotDuplicate(pkg.partnerId, merged, id);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await lockPackage(tx, id);
      await TourismService.assertFitsBookings(tx, pkg, merged);
      return TourismService.writePackage(tx, pkg, TourismService.dataOf(merged));
    });
    const summary = changed.map((k) => `${k}: ${TourismService.short(before[k])} → ${TourismService.short(merged[k])}`).join('; ');
    await this.audit(actor, 'TOURISM_PACKAGE_EDITED', `Edited "${pkg.title}" (${pkg.partner.businessName}): ${summary}. Reason: ${reason}`, id);
    await this.notifyUser(pkg.partner.userId, `The organisers updated "${updated.title}"`, `Changed: ${changed.join(', ')}. ${reason}`, '/dashboard/tourism/packages', 'APPROVAL');
    return packageOwnerView(updated);
  }

  /** Package rules a staff edit of a booking must still meet (the guest booking flow checks the same in quoteBooking). */
  private static bookingRuleProblem(
    pkg: TourismPackage,
    b: { start: Date; end: Date; nights: number; units: number; guests: number; datesChanged: boolean },
  ): string | null {
    if (b.datesChanged) {
      const days = eachDay(b.start, b.end);
      if (days[0] < pkg.availableFrom || days[days.length - 1] > pkg.availableTo) {
        return `The package is only available from ${dayKey(pkg.availableFrom)} to ${dayKey(pkg.availableTo)}.`;
      }
      if (pkg.kind === 'STAY' && (b.nights < pkg.minNights || b.nights > pkg.maxNights)) {
        return `This stay must be between ${pkg.minNights} and ${pkg.maxNights} nights.`;
      }
    }
    if (pkg.kind === 'STAY' && b.guests > b.units * pkg.maxGuestsPerUnit) {
      return `At most ${pkg.maxGuestsPerUnit} guests per room: add rooms or reduce guests.`;
    }
    return null;
  }

  private static short(v: unknown): string {
    const text = Array.isArray(v) ? v.join(', ') : String(v);
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
  }

  /**
   * Staff fix a booking: dates, rooms/places, guests, guest details and, while it is unpaid, the price.
   * New dates or more rooms are checked against the package's free capacity under the package lock.
   * A paid booking cannot change its total here (cancel and refund instead), so no money is ever out of step.
   */
  async adminEditBooking(actor: TourismActor, id: string, dto: AdminEditTourismBookingDto) {
    const reason = requireReason(dto.reason);
    await this.expireStale();
    const b = await this.prisma.tourismBooking.findUnique({ where: { id }, include: { partner: { select: { userId: true } } } });
    if (!b) throw new NotFoundException('Booking not found.');
    TourismService.assertVersion(b.updatedAt, dto.version, 'booking');
    const editable: string[] = [...OPEN_STATUSES, BOOKING_STATUS.CHECKED_IN];
    if (!editable.includes(b.status)) throw new BadRequestException('Only open bookings can be edited.');
    const paid = b.status === BOOKING_STATUS.CONFIRMED || b.status === BOOKING_STATUS.CHECKED_IN;
    const arrived = b.status === BOOKING_STATUS.CHECKED_IN;

    const wantsStay = dto.startDate !== undefined || dto.endDate !== undefined || dto.units !== undefined || dto.guests !== undefined;
    if (arrived && wantsStay) throw new BadRequestException('The guest has checked in: only guest details can change now.');
    if (paid && (dto.unitPriceInr !== undefined || dto.discountPct !== undefined)) {
      throw new BadRequestException('The price of a paid booking cannot change. Cancel it (the guest is refunded) and book again instead.');
    }

    const start = dto.startDate !== undefined ? parseDay(dto.startDate) : b.startDate;
    if (!start) throw new BadRequestException('Choose a valid start date.');
    const today = todayInIndia();
    if (dto.startDate !== undefined && start.getTime() !== b.startDate.getTime() && start <= today) {
      throw new BadRequestException('The new start date must be from tomorrow onwards.');
    }
    let end: Date;
    let nights: number;
    if (b.kind === 'STAY') {
      if (dto.endDate !== undefined) {
        const e = parseDay(dto.endDate);
        if (!e) throw new BadRequestException('Choose a valid check-out date.');
        end = e;
      } else {
        end = addDays(start, b.nights);
      }
      nights = daysBetween(start, end);
      if (nights < 1 || nights > 30) throw new BadRequestException('A stay must be between 1 and 30 nights.');
    } else {
      nights = b.nights;
      end = addDays(start, b.kind === 'PACKAGE' ? Math.max(1, b.nights) : 1);
    }
    const units = dto.units ?? b.units;
    const guests = b.kind === 'STAY' ? (dto.guests ?? Math.max(b.guests, units)) : units;
    if (b.kind === 'STAY' && guests < units) throw new BadRequestException('Each room needs at least one guest.');
    const unitPriceInr = dto.unitPriceInr ?? b.unitPriceInr;
    const discountPct = dto.discountPct ?? b.discountPct;
    const subtotal = b.kind === 'STAY' ? unitPriceInr * units * nights : unitPriceInr * units;
    const totalInr = subtotal - Math.round((subtotal * discountPct) / 100);
    if (paid && totalInr !== b.totalInr) {
      throw new BadRequestException(
        `This change would make the paid total ₹${totalInr.toLocaleString('en-IN')} instead of ₹${b.totalInr.toLocaleString('en-IN')}. Keep the same number of nights and rooms, or cancel and book again.`,
      );
    }

    let guestPhone = b.guestPhone;
    if (dto.guestPhone !== undefined) {
      const p = normalizeMobile(dto.guestPhone);
      if (!p) throw new BadRequestException('Enter a valid 10-digit mobile number.');
      guestPhone = p;
    }
    const guestName = dto.guestName !== undefined ? dto.guestName.trim() : b.guestName;
    const specialRequests = dto.specialRequests !== undefined ? dto.specialRequests.trim() || null : b.specialRequests;

    const next = { startDate: start, endDate: end, nights, units, guests, unitPriceInr, discountPct, totalInr, guestName, guestPhone, specialRequests };
    const changes: string[] = [];
    const label: Record<keyof typeof next, string> = {
      startDate: 'start date',
      endDate: 'end date',
      nights: 'nights',
      units: b.kind === 'STAY' ? 'rooms' : 'places',
      guests: 'guests',
      unitPriceInr: 'unit price',
      discountPct: 'discount %',
      totalInr: 'total',
      guestName: 'guest name',
      guestPhone: 'guest phone',
      specialRequests: 'special requests',
    };
    const show = (v: unknown) => (v instanceof Date ? dayKey(v) : v == null ? '—' : String(v));
    for (const k of Object.keys(next) as (keyof typeof next)[]) {
      if (show(next[k]) !== show(b[k])) changes.push(`${label[k]}: ${show(b[k])} → ${show(next[k])}`);
    }
    if (!changes.length) throw new BadRequestException('Nothing changed.');

    const datesChanged = start.getTime() !== b.startDate.getTime() || end.getTime() !== b.endDate.getTime();
    const stayChanged = datesChanged || units > b.units;
    const rulesApply = datesChanged || units !== b.units || guests !== b.guests;
    await this.prisma.$transaction(async (tx) => {
      if ((stayChanged || rulesApply) && b.packageId) {
        await lockPackage(tx, b.packageId);
        const pkg = await tx.tourismPackage.findUnique({ where: { id: b.packageId } });
        if (pkg) {
          // The same rules a guest booking meets: dates inside the package window, stay length, guests per room.
          const rule = TourismService.bookingRuleProblem(pkg, { start, end, nights, units, guests, datesChanged });
          if (rule) throw new BadRequestException(rule);
          if (stayChanged) {
            const now = new Date();
            const holding = await holdingBookings(tx, b.packageId, start, end, now, { excludeId: b.id });
            const full = firstFullDay(eachDay(start, end), pkg.capacityPerDay, holding, units);
            if (full) throw new ConflictException(`Not enough capacity left on ${full} for this change.`);
            if (pkg.totalCapacity != null) {
              const allActive = await tx.tourismBooking.findMany({
                where: {
                  packageId: b.packageId,
                  id: { not: b.id },
                  status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] },
                },
                select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
              });
              const usedTotal = allActive.filter((x) => x.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(x, now)).reduce((sum, x) => sum + x.units, 0);
              if (usedTotal + units > pkg.totalCapacity) {
                throw new ConflictException(`Not enough total slots left (${Math.max(0, pkg.totalCapacity - usedTotal)} of ${pkg.totalCapacity} remaining).`);
              }
            }
          }
        }
      }
      const moved = await tx.tourismBooking.updateMany({ where: { id: b.id, status: b.status, updatedAt: b.updatedAt }, data: next });
      if (moved.count === 0) throw new ConflictException('This booking changed meanwhile. Refresh and try again.');
    });

    const what = changes.join('; ');
    await this.audit(actor, 'TOURISM_BOOKING_EDITED', `Edited booking ${b.reference}: ${what}. Reason: ${reason}`, id);
    const msg = `The organisers updated booking ${b.reference} ("${b.packageTitle}"): ${what}. ${reason}`.slice(0, 900);
    await this.notifyUser(b.userId, `Booking ${b.reference} updated`, msg, '/trips', totalInr !== b.totalInr ? 'PAYMENT' : 'SYSTEM');
    await this.notifyUser(b.partner?.userId, `Booking ${b.reference} updated`, msg, '/dashboard/tourism/bookings');
    const fresh = await this.prisma.tourismBooking.findUnique({ where: { id }, include: { orders: true } });
    return bookingAdminView(fresh!);
  }
}
