import type { TourismBooking, TourismBookingOrder, TourismPackage, TourismPartnerDocument, TourismProfile, TourismReview, TourismReviewReply, User } from '@prisma/client';
import { publicFileUrl } from '../storage/public-url';
import { displayName } from '../users/users.service';
import { START_LINE, canReview, dayKey, distanceFromStart, todayInIndia, unitLabel } from './tourism.rules';

/** How tourism rows leave the API. Each audience sees only what it needs (no storage keys, no other people's data). */

type PartnerWithUser = TourismProfile & { user?: Pick<User, 'firstName' | 'lastName' | 'email' | 'phone'> | null };

/** Average and count of visible ratings. */
export interface RatingSummary {
  average: number | null;
  count: number;
}

export function partnerPublicView(p: TourismProfile, rating?: RatingSummary) {
  return {
    id: p.id,
    businessName: p.businessName,
    serviceType: p.serviceType,
    location: p.location,
    distanceFromStartLine: p.distanceFromStartLine,
    amenities: p.amenities ?? [],
    latitude: p.latitude ?? null,
    longitude: p.longitude ?? null,
    /** Approximate straight-line distance to the start line, from the partner's map pin. */
    distanceKm: distanceFromStart(p),
    verified: Boolean(p.verifiedAt),
    rating: rating ?? { average: null, count: 0 },
  };
}

export const startLineView = () => ({ name: START_LINE.name, latitude: START_LINE.latitude, longitude: START_LINE.longitude, approximate: true });

/** A package as guests see it on the website. */
export function packagePublicView(
  pkg: TourismPackage & { partner: TourismProfile },
  detail = false,
  rating?: RatingSummary,
  partnerRating?: RatingSummary,
  totalRemaining: number | null = null,
) {
  return {
    id: pkg.id,
    kind: pkg.kind,
    title: pkg.title,
    summary: pkg.summary,
    includes: pkg.includes,
    amenities: pkg.amenities ?? [],
    imageUrl: publicFileUrl(pkg.imageKey),
    priceInr: pkg.priceInr,
    unitLabel: unitLabel(pkg.kind),
    runnerDiscountPct: pkg.runnerDiscountPct,
    totalCapacity: pkg.totalCapacity ?? null,
    totalRemaining,
    maxGuestsPerUnit: pkg.maxGuestsPerUnit,
    durationNights: pkg.durationNights,
    minNights: pkg.minNights,
    maxNights: pkg.maxNights,
    availableFrom: dayKey(pkg.availableFrom),
    availableTo: dayKey(pkg.availableTo),
    mapsUrl: pkg.mapsUrl ?? null,
    featured: pkg.featured,
    rating: rating ?? { average: null, count: 0 },
    partner: partnerPublicView(pkg.partner, partnerRating),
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
    amenities: pkg.amenities ?? [],
    imageUrl: publicFileUrl(pkg.imageKey),
    priceInr: pkg.priceInr,
    unitLabel: unitLabel(pkg.kind),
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

type OrderLite = Pick<TourismBookingOrder, 'status' | 'amountPaise' | 'paidAt' | 'providerPaymentId' | 'refundedAt' | 'refundReference' | 'failureReason'> &
  Partial<Pick<TourismBookingOrder, 'method' | 'receipt' | 'providerOrderId'>>;

function paymentOf(orders: OrderLite[] | undefined) {
  const paid = orders?.find((o) => o.status !== 'CREATED');
  if (!paid) return null;
  return {
    status: paid.status,
    amountInr: Math.round(paid.amountPaise / 100),
    paidAt: paid.paidAt?.toISOString() ?? null,
    paymentId: paid.providerPaymentId,
    method: paid.method ?? null,
    receipt: paid.receipt ?? null,
    orderId: paid.providerOrderId ?? null,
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
  b: TourismBooking & {
    partner?: PartnerWithUser | null;
    package?: Pick<TourismPackage, 'cancellationPolicy' | 'imageKey' | 'mapsUrl'> | null;
    orders?: OrderLite[];
    review?: (TourismReview & { replies?: TourismReviewReply[] }) | null;
  },
  today: Date = todayInIndia(),
) {
  const confirmed = b.status === 'CONFIRMED' || b.status === 'CHECKED_IN';
  return {
    ...bookingCore(b),
    guestName: b.guestName,
    guestPhone: b.guestPhone,
    guestEmail: b.guestEmail,
    imageUrl: publicFileUrl(b.package?.imageKey),
    cancellationPolicy: b.package?.cancellationPolicy ?? null,
    mapsUrl: b.package?.mapsUrl ?? null,
    location: b.partner?.location ?? null,
    partnerId: b.partnerId,
    mapPin: b.partner && b.partner.latitude != null && b.partner.longitude != null ? { latitude: b.partner.latitude, longitude: b.partner.longitude } : null,
    partnerContact:
      confirmed && b.partner?.user
        ? { name: displayName(b.partner.user), phone: b.partner.user.phone, email: b.partner.user.email }
        : null,
    payment: paymentOf(b.orders),
    /** A voucher can be shown once the booking is confirmed (paid or free). */
    hasVoucher: confirmed || b.status === 'NO_SHOW',
    canReview: Boolean(b.packageId || b.partnerId) && canReview(b, today),
    review: b.review ? reviewOwnView(b.review) : null,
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
    updatedAt: b.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------- reviews

type ReviewWithReplies = TourismReview & { replies?: TourismReviewReply[] };

/** One message in the conversation under a review. */
export function reviewReplyView(rep: TourismReviewReply) {
  return {
    id: rep.id,
    reviewId: rep.reviewId,
    userId: rep.userId,
    authorName: rep.authorName,
    authorRole: rep.authorRole,
    body: rep.body,
    createdAt: rep.createdAt.toISOString(),
    editedAt: rep.editedAt?.toISOString() ?? null,
  };
}

/** A review as everyone sees it on the website, with its conversation (oldest message first). */
export function reviewPublicView(r: ReviewWithReplies) {
  return {
    id: r.id,
    userId: r.userId,
    packageId: r.packageId,
    authorName: r.authorName,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
    replies: [...(r.replies ?? [])].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(reviewReplyView),
  };
}

/** The guest's own review (includes whether staff hid it). */
export function reviewOwnView(r: ReviewWithReplies) {
  return { ...reviewPublicView(r), hidden: r.hidden, hiddenReason: r.hiddenReason, updatedAt: r.updatedAt.toISOString() };
}

/** A review as the partner (and staff) see it: with the booking it belongs to and how many reports are open. */
export function reviewManageView(
  r: ReviewWithReplies & { booking?: Pick<TourismBooking, 'reference' | 'packageTitle' | 'partnerName' | 'startDate'> | null; _count?: { reports?: number } },
) {
  return {
    ...reviewOwnView(r),
    openReports: r._count?.reports ?? 0,
    packageId: r.packageId,
    partnerId: r.partnerId,
    bookingReference: r.booking?.reference ?? null,
    packageTitle: r.booking?.packageTitle ?? null,
    partnerName: r.booking?.partnerName ?? null,
    stayDate: r.booking ? dayKey(r.booking.startDate) : null,
  };
}

// ---------------------------------------------------------------- verification

export function documentView(d: TourismPartnerDocument) {
  return { id: d.id, docType: d.docType, contentType: d.contentType, uploadedAt: d.uploadedAt.toISOString() };
}

/** Where the partner stands with "Get verified". */
export function verificationState(p: Pick<TourismProfile, 'verifiedAt' | 'verificationRequestedAt' | 'verificationNote'>): 'VERIFIED' | 'REQUESTED' | 'NEEDS_CHANGES' | 'NOT_REQUESTED' {
  if (p.verifiedAt) return 'VERIFIED';
  if (p.verificationRequestedAt) return 'REQUESTED';
  if (p.verificationNote) return 'NEEDS_CHANGES';
  return 'NOT_REQUESTED';
}

export function partnerVerificationView(p: TourismProfile & { documents?: TourismPartnerDocument[] }) {
  return {
    state: verificationState(p),
    verifiedAt: p.verifiedAt?.toISOString() ?? null,
    requestedAt: p.verificationRequestedAt?.toISOString() ?? null,
    note: p.verificationNote,
    documents: (p.documents ?? []).map(documentView),
  };
}
