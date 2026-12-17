import type { TourismBooking, TourismBookingOrder, TourismPackage, TourismProfile, User } from '@prisma/client';
import { publicFileUrl } from '../storage/public-url';
import { displayName } from '../users/users.service';
import { dayKey, unitLabel } from './tourism.rules';

/** How tourism rows leave the API. Each audience sees only what it needs (no storage keys, no other people's data). */

type PartnerWithUser = TourismProfile & { user?: Pick<User, 'firstName' | 'lastName' | 'email' | 'phone'> | null };

export function partnerPublicView(p: TourismProfile) {
  return {
    id: p.id,
    businessName: p.businessName,
    serviceType: p.serviceType,
    location: p.location,
    distanceFromStartLine: p.distanceFromStartLine,
  };
}

/** A package as guests see it on the website. */
export function packagePublicView(pkg: TourismPackage & { partner: TourismProfile }, detail = false) {
  return {
    id: pkg.id,
    kind: pkg.kind,
    title: pkg.title,
    summary: pkg.summary,
    includes: pkg.includes,
    imageUrl: publicFileUrl(pkg.imageKey),
    priceInr: pkg.priceInr,
    unitLabel: unitLabel(pkg.kind),
    runnerDiscountPct: pkg.runnerDiscountPct,
    maxGuestsPerUnit: pkg.maxGuestsPerUnit,
    durationNights: pkg.durationNights,
    minNights: pkg.minNights,
    maxNights: pkg.maxNights,
    availableFrom: dayKey(pkg.availableFrom),
    availableTo: dayKey(pkg.availableTo),
    featured: pkg.featured,
    partner: partnerPublicView(pkg.partner),
    ...(detail ? { description: pkg.description, cancellationPolicy: pkg.cancellationPolicy } : {}),
  };
}

/** A package as its owner (or staff) sees it: everything except the storage key. */
export function packageOwnerView(pkg: TourismPackage, bookingCounts?: Record<string, number>) {
  return {
    id: pkg.id,
    kind: pkg.kind,
    title: pkg.title,
    summary: pkg.summary,
    description: pkg.description,
    includes: pkg.includes,
    imageUrl: publicFileUrl(pkg.imageKey),
    priceInr: pkg.priceInr,
    unitLabel: unitLabel(pkg.kind),
    runnerDiscountPct: pkg.runnerDiscountPct,
    capacityPerDay: pkg.capacityPerDay,
    maxGuestsPerUnit: pkg.maxGuestsPerUnit,
    durationNights: pkg.durationNights,
    minNights: pkg.minNights,
    maxNights: pkg.maxNights,
    availableFrom: dayKey(pkg.availableFrom),
    availableTo: dayKey(pkg.availableTo),
    cancellationPolicy: pkg.cancellationPolicy,
    status: pkg.status,
    adminNote: pkg.adminNote,
    featured: pkg.featured,
    submittedAt: pkg.submittedAt?.toISOString() ?? null,
    reviewedAt: pkg.reviewedAt?.toISOString() ?? null,
    createdAt: pkg.createdAt.toISOString(),
    updatedAt: pkg.updatedAt.toISOString(),
    bookingCounts: bookingCounts ?? {},
  };
}

type OrderLite = Pick<TourismBookingOrder, 'status' | 'amountPaise' | 'paidAt' | 'providerPaymentId' | 'refundedAt' | 'refundReference' | 'failureReason'>;

function paymentOf(orders: OrderLite[] | undefined) {
  const paid = orders?.find((o) => o.status !== 'CREATED');
  if (!paid) return null;
  return {
    status: paid.status,
    amountInr: Math.round(paid.amountPaise / 100),
    paidAt: paid.paidAt?.toISOString() ?? null,
    paymentId: paid.providerPaymentId,
    refundedAt: paid.refundedAt?.toISOString() ?? null,
    refundReference: paid.refundReference,
    note: paid.status === 'REFUND_DUE' ? paid.failureReason : null,
  };
}

function bookingCore(b: TourismBooking) {
  return {
    id: b.id,
    reference: b.reference,
    packageId: b.packageId,
    kind: b.kind,
    packageTitle: b.packageTitle,
    partnerName: b.partnerName,
    startDate: dayKey(b.startDate),
    endDate: dayKey(b.endDate),
    nights: b.nights,
    units: b.units,
    guests: b.guests,
    unitPriceInr: b.unitPriceInr,
    discountPct: b.discountPct,
    totalInr: b.totalInr,
    status: b.status,
    respondBy: b.respondBy?.toISOString() ?? null,
    acceptedAt: b.acceptedAt?.toISOString() ?? null,
    payBy: b.payBy?.toISOString() ?? null,
    paidAt: b.paidAt?.toISOString() ?? null,
    partnerNote: b.partnerNote,
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelledBy: b.cancelledBy,
    cancelReason: b.cancelReason,
    refundStatus: b.refundStatus,
    specialRequests: b.specialRequests,
    createdAt: b.createdAt.toISOString(),
  };
}

/** The guest's own booking. The partner's contact details appear once the booking is paid. */
export function bookingGuestView(
  b: TourismBooking & { partner?: PartnerWithUser | null; package?: Pick<TourismPackage, 'cancellationPolicy' | 'imageKey'> | null; orders?: OrderLite[] },
) {
  const confirmed = b.status === 'CONFIRMED' || b.status === 'CHECKED_IN';
  return {
    ...bookingCore(b),
    imageUrl: publicFileUrl(b.package?.imageKey),
    cancellationPolicy: b.package?.cancellationPolicy ?? null,
    location: b.partner?.location ?? null,
    partnerContact:
      confirmed && b.partner?.user
        ? { name: displayName(b.partner.user), phone: b.partner.user.phone, email: b.partner.user.email }
        : null,
    payment: paymentOf(b.orders),
  };
}

/** A booking as the partner sees it. Guest phone and email appear only once the partner has accepted the request. */
export function bookingPartnerView(b: TourismBooking & { orders?: OrderLite[] }) {
  const accepted = b.acceptedAt !== null && b.status !== 'DECLINED';
  return {
    ...bookingCore(b),
    guestName: b.guestName,
    guestPhone: accepted ? b.guestPhone : null,
    guestEmail: accepted ? b.guestEmail : null,
    payment: paymentOf(b.orders),
  };
}

export function bookingAdminView(b: TourismBooking & { orders?: OrderLite[] }) {
  return {
    ...bookingCore(b),
    partnerId: b.partnerId,
    guestName: b.guestName,
    guestPhone: b.guestPhone,
    guestEmail: b.guestEmail,
    guestAccountDeleted: b.userId === null,
    payment: paymentOf(b.orders),
  };
}
