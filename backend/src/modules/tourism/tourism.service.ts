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
import type { CreateTourismBookingDto, CreateTourismPackageDto, MarkTourismRefundedDto, PackageDecision, UpdateTourismPackageDto } from './dto/tourism.dto';
import {
  BOOKING_STATUS,
  MAX_OPEN_REQUESTS_PER_GUEST,
  ORDER_STATUS,
  PACKAGE_STATUS,
  PAY_HOURS,
  REFUND_STATUS,
  RESPOND_HOURS,
  REVIEWED_FIELDS,
  addDays,
  dayKey,
  daysBetween,
  eachDay,
  firstFullDay,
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
import { bookingAdminView, bookingGuestView, bookingPartnerView, packageOwnerView, packagePublicView } from './tourism.views';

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

/** Statuses in which a booking is still "live" and can be cancelled. */
const OPEN_STATUSES: string[] = [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED];

/**
 * The tourism marketplace: partners publish packages, staff review them, guests book, partners accept, guests pay
 * (TourismPaymentsService), and staff oversee cancellations and refunds.
 */
@Injectable()
export class TourismService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ================================================================ shared

  /** Requests and unpaid acceptances past their deadline become EXPIRED (their capacity is already free). */
  async expireStale(now = new Date()) {
    await this.prisma.tourismBooking.updateMany({
      where: { status: BOOKING_STATUS.REQUESTED, respondBy: { lt: now } },
      data: { status: BOOKING_STATUS.EXPIRED },
    });
    await this.prisma.tourismBooking.updateMany({
      where: { status: BOOKING_STATUS.AWAITING_PAYMENT, payBy: { lt: now } },
      data: { status: BOOKING_STATUS.EXPIRED },
    });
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
    return this.notifications.notifyAdmins({ category, title, message, href: '/admin/tourism' }).then(() => undefined);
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
    return rows.map((p) => packagePublicView(p));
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
    return {
      ...packagePublicView(pkg, true),
      availability: [...left].map(([date, remaining]) => ({ date, remaining })),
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
      priceInr: pkg.priceInr,
      runnerDiscountPct: pkg.runnerDiscountPct,
      capacityPerDay: pkg.capacityPerDay,
      maxGuestsPerUnit: pkg.maxGuestsPerUnit,
      durationNights: pkg.durationNights,
      minNights: pkg.minNights,
      maxNights: pkg.maxNights,
      availableFrom: dayKey(pkg.availableFrom),
      availableTo: dayKey(pkg.availableTo),
      cancellationPolicy: pkg.cancellationPolicy,
    };
  }

  private static clean(input: PackageInput): PackageInput {
    return {
      ...input,
      title: input.title.trim(),
      summary: input.summary.trim(),
      description: input.description.trim(),
      cancellationPolicy: input.cancellationPolicy.trim(),
      includes: [...new Set(input.includes.map((i) => i.trim()).filter(Boolean))],
      // Fields that do not apply to a kind are kept at their defaults so they cannot confuse pricing.
      durationNights: input.kind === 'PACKAGE' ? input.durationNights : 0,
      minNights: input.kind === 'STAY' ? input.minNights : 1,
      maxNights: input.kind === 'STAY' ? input.maxNights : 1,
      maxGuestsPerUnit: input.kind === 'STAY' ? input.maxGuestsPerUnit : 1,
    };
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
    const problem = packageProblem(input);
    if (problem) throw new BadRequestException(problem);
    const count = await this.prisma.tourismPackage.count({ where: { partnerId: profile.id } });
    if (count >= 50) throw new BadRequestException('You can have at most 50 packages. Delete old drafts first.');
    const created = await this.prisma.tourismPackage.create({ data: { partnerId: profile.id, status: PACKAGE_STATUS.DRAFT, ...TourismService.dataOf(input) } });
    return packageOwnerView(created);
  }

  /**
   * Edits a package. Changing what guests buy (price, dates, description...) on a live package sends it back to
   * staff review; capacity alone can change at any time. Existing bookings keep their own snapshot.
   */
  async updatePackage(userId: string, id: string, dto: UpdateTourismPackageDto) {
    const { profile, pkg } = await this.ownPackage(userId, id);
    const before = TourismService.inputOf(pkg);
    const merged = TourismService.clean({ ...before, ...(dto as Partial<PackageInput>) });
    const problem = packageProblem(merged);
    if (problem) throw new BadRequestException(problem);

    const changed = REVIEWED_FIELDS.some((f) => JSON.stringify(merged[f]) !== JSON.stringify(before[f]));
    const backToReview = changed && pkg.status === PACKAGE_STATUS.APPROVED;
    const updated = await this.prisma.tourismPackage.update({
      where: { id },
      data: {
        ...TourismService.dataOf(merged),
        ...(backToReview ? { status: PACKAGE_STATUS.PENDING, submittedAt: new Date(), adminNote: null } : {}),
      },
    });
    if (backToReview) {
      await this.notifyAdmins(`Tourism package changed: ${updated.title}`, `${profile.businessName} edited a live package; it is hidden until you approve it again.`);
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
    return { imageUrl: publicFileUrl(key) };
  }

  async removePackagePhoto(userId: string, id: string) {
    const { pkg } = await this.ownPackage(userId, id);
    if (pkg.imageKey) {
      await this.prisma.tourismPackage.update({ where: { id }, data: { imageKey: null } });
      await this.storage.delete('public', pkg.imageKey);
    }
    return { imageUrl: null };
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
    const open = await this.prisma.tourismBooking.findMany({
      where: { userId, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT] } },
      select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
    });
    if (open.filter((b) => holdsCapacity(b, now)).length >= MAX_OPEN_REQUESTS_PER_GUEST) {
      throw new BadRequestException(`You already have ${MAX_OPEN_REQUESTS_PER_GUEST} open requests. Wait for answers or cancel one first.`);
    }

    const respondBy = new Date(Math.min(now.getTime() + RESPOND_HOURS * 3_600_000, istInstant(q.startDate).getTime()));
    const booking = await this.prisma.$transaction(async (tx) => {
      await lockPackage(tx, pkg.id);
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
        package: { select: { cancellationPolicy: true, imageKey: true } },
        orders: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((b) => bookingGuestView(b));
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
        const pkg = await tx.tourismPackage.findUnique({ where: { id: b.packageId }, select: { capacityPerDay: true } });
        const holding = await holdingBookings(tx, b.packageId, b.startDate, b.endDate, now, { committedOnly: true, excludeId: b.id });
        const full = pkg ? firstFullDay(eachDay(b.startDate, b.endDate), pkg.capacityPerDay, holding, b.units) : null;
        if (full) throw new ConflictException(`You no longer have enough capacity on ${full}. Decline this request or raise your capacity first.`);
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
    await this.prisma.tourismBooking.update({ where: { id: b.id }, data: { status: outcome } });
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

  async reviewPackage(actor: TourismActor, id: string, decision: PackageDecision, note?: string) {
    const pkg = await this.prisma.tourismPackage.findUnique({ where: { id }, include: { partner: true } });
    if (!pkg) throw new NotFoundException('Package not found.');
    const reason = note?.trim() || null;

    let status: string;
    if (decision === 'approve') {
      if (pkg.status !== PACKAGE_STATUS.PENDING && pkg.status !== PACKAGE_STATUS.HIDDEN) throw new BadRequestException('Only pending or hidden packages can be approved.');
      if (pkg.partner.status !== 'approved') throw new BadRequestException('Approve the tourism partner first.');
      status = PACKAGE_STATUS.APPROVED;
    } else {
      if (!reason) throw new BadRequestException('Tell the partner why (it is shown to them).');
      if (decision === 'reject' && pkg.status !== PACKAGE_STATUS.PENDING) throw new BadRequestException('Only pending packages can be rejected.');
      if (decision === 'hide' && pkg.status !== PACKAGE_STATUS.APPROVED) throw new BadRequestException('Only live packages can be hidden.');
      status = decision === 'reject' ? PACKAGE_STATUS.REJECTED : PACKAGE_STATUS.HIDDEN;
    }

    const updated = await this.prisma.tourismPackage.update({
      where: { id },
      data: { status, adminNote: reason, reviewedAt: new Date(), reviewedById: actor.id, ...(status === PACKAGE_STATUS.APPROVED ? {} : { featured: false }) },
    });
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
      include: { partner: { select: { businessName: true } } },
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
}
