// In-memory tourism API for the tourism e2e test: public listing (filters, map, hotel page, reviews), the guest's
// trips (voucher, receipt, review), the partner's verification documents / location / amenities / review replies,
// and the organisers' edits, verification and review moderation. Follows the backend's rules closely enough to
// drive the real Next.js pages and server actions.
import { randomUUID } from "node:crypto";

export const TOURISM_USER_ID = "u-tourism";
export const GUEST_USER_ID = "u-runner";
export const PARTNER_ID = "11111111-1111-4111-8111-111111111111";
export const STAY_ID = "22222222-2222-4222-8222-222222222222";
export const TOUR_ID = "33333333-3333-4333-8333-333333333333";
export const DONE_BOOKING_ID = "44444444-4444-4444-8444-444444444444";
export const OPEN_BOOKING_ID = "55555555-5555-4555-8555-555555555555";
const START = { name: "Vishwa Shanti Stupa, Ratnagiri Hills", latitude: 25.0062, longitude: 85.4394, approximate: true };
const AMENITIES = ["AC", "WIFI", "BREAKFAST", "PARKING", "HOT_WATER", "POWER_BACKUP", "RESTAURANT", "ROOM_SERVICE", "TV", "LIFT", "WHEELCHAIR_ACCESS", "LAUNDRY", "AIRPORT_PICKUP", "RACE_SHUTTLE", "EARLY_BREAKFAST", "LATE_CHECKOUT"];
const DOC_TYPES = ["GST", "TRADE_LICENCE", "HOTEL_REGISTRATION", "ID_PROOF", "FIRE_NOC", "OTHER"];

let store;
export function resetTourism() {
  store = {
    partner: {
      id: PARTNER_ID, userId: TOURISM_USER_ID, businessName: "Hotel Ratna", serviceType: "Hotel / Resort", location: "Kund Market, Rajgir",
      distanceFromStartLine: null, inventoryCapacity: "20 rooms", discountOffering: null, status: "approved", submittedAt: "2026-12-01T00:00:00Z",
      latitude: 25.0302, longitude: 85.4207, amenities: ["PARKING", "WIFI"], verifiedAt: null, verificationRequestedAt: null, verificationNote: null,
    },
    documents: [],
    packages: [
      pkg({ id: STAY_ID, kind: "STAY", title: "Deluxe AC room", priceInr: 3500, amenities: ["AC", "BREAKFAST"], unitLabel: "room per night" }),
      pkg({ id: TOUR_ID, kind: "TOUR", title: "Nalanda heritage walk", priceInr: 900, amenities: [], unitLabel: "seat" }),
    ],
    bookings: [
      booking({ id: DONE_BOOKING_ID, reference: "RMT-DONE22", status: "CHECKED_IN", paid: true }),
      booking({ id: OPEN_BOOKING_ID, reference: "RMT-OPEN33", status: "AWAITING_PAYMENT", paid: false }),
    ],
    reviews: [],
    log: [],
  };
  return store;
}
export const tourismStore = () => store;

function pkg(over) {
  return {
    summary: "A clean room close to the start line.", description: "Air-conditioned double room with breakfast and race-morning shuttle.", includes: ["Breakfast"],
    imageUrl: null, runnerDiscountPct: 10, capacityPerDay: 5, maxGuestsPerUnit: 2, durationNights: 0, minNights: 1, maxNights: 3,
    availableFrom: "2027-11-18", availableTo: "2027-11-23", cancellationPolicy: "Free cancellation until 7 days before arrival.", status: "APPROVED",
    adminNote: null, featured: false, submittedAt: null, reviewedAt: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", bookingCounts: {},
    ...over,
  };
}

function booking({ id, reference, status, paid }) {
  return {
    id, reference, packageId: STAY_ID, partnerId: PARTNER_ID, kind: "STAY", packageTitle: "Deluxe AC room", partnerName: "Hotel Ratna",
    startDate: "2027-11-20", endDate: "2027-11-22", nights: 2, units: 1, guests: 2, unitPriceInr: 3500, discountPct: 0, totalInr: 7000, status,
    respondBy: null, acceptedAt: "2026-12-10T00:00:00Z", payBy: paid ? null : "2027-11-01T00:00:00Z", paidAt: paid ? "2026-12-10T06:00:00Z" : null,
    partnerNote: null, cancelledAt: null, cancelledBy: null, cancelReason: null, refundStatus: null, specialRequests: null, createdAt: "2026-12-09T00:00:00Z",
    guestName: "Neha Runner", guestPhone: "9876543213", guestEmail: "runner@example.com", guestAccountDeleted: false, userId: GUEST_USER_ID,
    payment: paid
      ? { status: "PAID", amountInr: 7000, paidAt: "2026-12-10T06:00:00Z", paymentId: "pay_TEST123", method: "upi", receipt: `tour_${reference}`, orderId: "order_T1", refundedAt: null, refundReference: null, note: null }
      : null,
  };
}

const rating = (rows) => {
  const vis = rows.filter((r) => !r.hidden);
  return { average: vis.length ? Math.round((vis.reduce((a, r) => a + r.rating, 0) / vis.length) * 10) / 10 : null, count: vis.length };
};
const distanceKm = (p) => {
  if (p.latitude == null || p.longitude == null) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(p.latitude - START.latitude) / 2) ** 2 + Math.cos(rad(START.latitude)) * Math.cos(rad(p.latitude)) * Math.sin(rad(p.longitude - START.longitude) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 10) / 10;
};
const verificationState = (p) => (p.verifiedAt ? "VERIFIED" : p.verificationRequestedAt ? "REQUESTED" : p.verificationNote ? "NEEDS_CHANGES" : "NOT_REQUESTED");
const verification = () => ({
  state: verificationState(store.partner),
  verifiedAt: store.partner.verifiedAt,
  requestedAt: store.partner.verificationRequestedAt,
  note: store.partner.verificationNote,
  documents: store.documents.map(({ id, docType, contentType, uploadedAt }) => ({ id, docType, contentType, uploadedAt })),
});
const partnerPublic = () => ({
  id: store.partner.id, businessName: store.partner.businessName, serviceType: store.partner.serviceType, location: store.partner.location,
  distanceFromStartLine: null, amenities: store.partner.amenities, latitude: store.partner.latitude, longitude: store.partner.longitude,
  distanceKm: distanceKm(store.partner), verified: Boolean(store.partner.verifiedAt), rating: rating(store.reviews),
});
const publicPkg = (p) => ({ ...p, rating: rating(store.reviews.filter((r) => r.packageId === p.id)), partner: partnerPublic() });
const publicReview = (r) => ({ id: r.id, userId: r.userId ?? null, packageId: r.packageId, authorName: r.authorName, rating: r.rating, comment: r.comment, createdAt: r.createdAt, replies: r.replies ?? [] });
const ownReview = (r) => ({ ...publicReview(r), hidden: r.hidden, hiddenReason: r.hiddenReason, updatedAt: r.updatedAt });
const managedReview = (r) => ({ ...ownReview(r), packageId: r.packageId, partnerId: PARTNER_ID, bookingReference: "RMT-DONE22", packageTitle: "Deluxe AC room", partnerName: "Hotel Ratna", stayDate: "2027-11-20" });
const guestBooking = (b) => {
  const review = store.reviews.find((r) => r.bookingId === b.id) ?? null;
  return {
    ...b, imageUrl: null, cancellationPolicy: "Free cancellation until 7 days before arrival.", location: store.partner.location, partnerId: PARTNER_ID,
    mapPin: { latitude: store.partner.latitude, longitude: store.partner.longitude },
    partnerContact: b.status === "CONFIRMED" || b.status === "CHECKED_IN" ? { name: "Ravi Ratna", phone: "9876500000", email: "hotel@example.com" } : null,
    hasVoucher: b.status === "CONFIRMED" || b.status === "CHECKED_IN", canReview: b.status === "CHECKED_IN", review: review ? ownReview(review) : null,
  };
};
const details = () => ({
  id: PARTNER_ID, businessName: store.partner.businessName, status: store.partner.status, amenities: store.partner.amenities,
  latitude: store.partner.latitude, longitude: store.partner.longitude, distanceKm: distanceKm(store.partner), verification: verification(),
});
const identity = { firstName: "Ravi", lastName: "Ratna", fullName: "Ravi Ratna", email: "hotel@example.com", phone: "9876500000" };
const now = () => new Date().toISOString();

export function tourismRoutes({ req, res, path, body, user, send }) {
  const isPartner = user?.id === TOURISM_USER_ID;
  const isGuest = user?.id === GUEST_USER_ID;
  const isAdmin = user?.role === "SUPER_ADMIN";
  const method = req.method;
  let m;

  // ---------------------------------------------------------------- public
  if (path === "/tourism/meta") return send(200, { startLine: START, amenities: AMENITIES, documentTypes: DOC_TYPES }), true;
  if (path === "/tourism/packages" && method === "GET") return send(200, store.packages.filter((p) => p.status === "APPROVED").map(publicPkg)), true;
  if ((m = path.match(/^\/tourism\/packages\/([^/]+)$/)) && method === "GET") {
    const p = store.packages.find((x) => x.id === m[1] && x.status === "APPROVED");
    if (!p) return send(404, { statusCode: 404, message: "This offer is not available." }), true;
    const availability = ["2027-11-18", "2027-11-19", "2027-11-20", "2027-11-21", "2027-11-22", "2027-11-23"].map((date) => ({ date, remaining: 3 }));
    return send(200, { ...publicPkg(p), availability, reviews: store.reviews.filter((r) => r.packageId === p.id && !r.hidden).map(publicReview), startLine: START }), true;
  }
  if ((m = path.match(/^\/tourism\/partners\/([^/]+)$/))) {
    if (m[1] !== PARTNER_ID) return send(404, { statusCode: 404, message: "This partner is not listed." }), true;
    return send(200, { partner: partnerPublic(), startLine: START, packages: store.packages.filter((p) => p.status === "APPROVED").map(publicPkg), reviews: store.reviews.filter((r) => !r.hidden).map(publicReview) }), true;
  }

  // ---------------------------------------------------------------- guest
  if (path === "/tourism/bookings/me" && isGuest) return send(200, store.bookings.map(guestBooking)), true;
  if ((m = path.match(/^\/tourism\/bookings\/([^/]+)$/)) && method === "GET" && user) {
    const b = store.bookings.find((x) => x.id === m[1] && x.userId === user.id);
    return b ? send(200, guestBooking(b)) : send(404, { statusCode: 404, message: "Booking not found." }), true;
  }
  if ((m = path.match(/^\/tourism\/bookings\/([^/]+)\/review$/)) && method === "POST" && user) {
    const b = store.bookings.find((x) => x.id === m[1] && x.userId === user.id);
    if (!b) return send(404, { statusCode: 404, message: "Booking not found." }), true;
    if (b.status !== "CHECKED_IN") return send(400, { statusCode: 400, message: "You can rate this once your stay or tour has taken place." }), true;
    store.log.push({ op: "review", body });
    let r = store.reviews.find((x) => x.bookingId === b.id);
    if (r) Object.assign(r, { rating: body.rating, comment: body.comment ?? null, updatedAt: now() });
    else {
      r = { id: randomUUID(), bookingId: b.id, packageId: b.packageId, authorName: "Neha R.", rating: body.rating, comment: body.comment ?? null, hidden: false, hiddenReason: null, replies: [], userId: user.id, createdAt: now(), updatedAt: now() };
      store.reviews.push(r);
    }
    return send(200, ownReview(r)), true;
  }

  // ---------------------------------------------------------------- partner
  if (path === "/partners/dashboard" && isPartner) return send(200, { role: "TOURISM_PARTNER", accountStatus: "ACTIVE", identity, profile: store.partner }), true;
  if (path === "/tourism/partner/details" && isPartner) {
    if (method === "PATCH") {
      store.log.push({ op: "details", body });
      if (body.latitude != null && (body.latitude < 24.5 || body.latitude > 25.6)) return send(400, { statusCode: 400, message: "That location is not near Rajgir." }), true;
      if (body.amenities) store.partner.amenities = AMENITIES.filter((a) => body.amenities.includes(a));
      if (body.latitude !== undefined) store.partner.latitude = body.latitude;
      if (body.longitude !== undefined) store.partner.longitude = body.longitude;
    }
    return send(200, details()), true;
  }
  if (path === "/tourism/partner/documents" && method === "POST" && isPartner) {
    const type = new URL(req.url, "http://mock").searchParams.get("type");
    if (!DOC_TYPES.includes(type)) return send(400, { statusCode: 400, message: "Choose which document this is." }), true;
    store.documents.push({ id: randomUUID(), docType: type, contentType: "application/pdf", uploadedAt: now() });
    store.log.push({ op: "upload", type });
    return send(200, details()), true;
  }
  if ((m = path.match(/^\/tourism\/partner\/documents\/([^/]+)$/)) && method === "DELETE" && isPartner) {
    store.documents = store.documents.filter((d) => d.id !== m[1]);
    return send(200, details()), true;
  }
  if (path === "/tourism/partner/verification/request" && isPartner) {
    if (!store.documents.length) return send(400, { statusCode: 400, message: "Upload at least one document first." }), true;
    store.partner.verificationRequestedAt = now();
    return send(200, details()), true;
  }
  if (path === "/tourism/partner/reviews" && isPartner) return send(200, { ...rating(store.reviews), reviews: store.reviews.map(managedReview) }), true;
  // The conversation under a review: the badge comes from who is signed in (like the real API).
  if ((m = path.match(/^\/tourism\/reviews\/([^/]+)\/replies$/)) && method === "POST" && user) {
    const r = store.reviews.find((x) => x.id === m[1] && !x.hidden);
    if (!r) return send(404, { statusCode: 404, message: "This review is no longer available." }), true;
    if (!body.body || !String(body.body).trim()) return send(400, { statusCode: 400, message: "Write a reply of 1 to 1000 characters." }), true;
    const role = isAdmin ? "ADMIN" : isPartner ? "OWNER" : "USER";
    const reply = { id: randomUUID(), reviewId: r.id, userId: user.id, authorName: role === "OWNER" ? store.partner.businessName : role === "ADMIN" ? "Rajgir Marathon team" : "Neha R.", authorRole: role, body: String(body.body).trim(), createdAt: now(), editedAt: null };
    (r.replies ??= []).push(reply);
    store.log.push({ op: "reply", role });
    return send(200, reply), true;
  }
  if (path === "/tourism/partner/packages" && isPartner) return send(200, { partnerStatus: "approved", packages: store.packages }), true;
  if (path === "/tourism/partner/bookings" && isPartner) return send(200, store.bookings), true;

  // ---------------------------------------------------------------- organisers
  if (!isAdmin) return false;
  const adminPartner = () => ({
    id: PARTNER_ID, businessName: store.partner.businessName, serviceType: store.partner.serviceType, location: store.partner.location, status: "approved",
    contactName: "Ravi Ratna", contactEmail: "hotel@example.com", contactPhone: "9876500000", accountSuspended: false,
  });
  if (path === "/admin/tourism/packages" && method === "GET") return send(200, store.packages.map((p) => ({ ...p, partner: adminPartner() }))), true;
  if ((m = path.match(/^\/admin\/tourism\/packages\/([^/]+)$/)) && method === "PATCH") {
    const p = store.packages.find((x) => x.id === m[1]);
    if (!p) return send(404, { statusCode: 404, message: "Package not found." }), true;
    if (!body.reason || body.reason.length < 3) return send(400, { statusCode: 400, message: "Please give a short reason." }), true;
    const { reason, version, ...fields } = body;
    if (version !== undefined && version !== p.updatedAt) {
      return send(409, { statusCode: 409, message: "This package was changed by someone else after you opened it. Reload to see the latest version, then try again." }), true;
    }
    store.log.push({ op: "admin-edit-package", id: p.id, fields, reason });
    Object.assign(p, fields, { updatedAt: now() });
    return send(200, p), true;
  }
  if (path === "/admin/tourism/bookings" && method === "GET") return send(200, store.bookings), true;
  if ((m = path.match(/^\/admin\/tourism\/bookings\/([^/]+)$/)) && method === "PATCH") {
    const b = store.bookings.find((x) => x.id === m[1]);
    if (!b) return send(404, { statusCode: 404, message: "Booking not found." }), true;
    const paid = b.status === "CONFIRMED" || b.status === "CHECKED_IN";
    if (paid && (body.unitPriceInr !== undefined || body.discountPct !== undefined)) return send(400, { statusCode: 400, message: "The price of a paid booking cannot change." }), true;
    const { reason, ...fields } = body;
    store.log.push({ op: "admin-edit-booking", id: b.id, fields, reason });
    Object.assign(b, fields);
    if (fields.unitPriceInr !== undefined) b.totalInr = fields.unitPriceInr * b.units * b.nights;
    return send(200, b), true;
  }
  if (path === "/admin/tourism/partners") {
    return send(200, [
      {
        ...adminPartner(), submittedAt: store.partner.submittedAt, amenities: store.partner.amenities, latitude: store.partner.latitude, longitude: store.partner.longitude,
        distanceKm: distanceKm(store.partner), packageCount: store.packages.length, bookingCount: store.bookings.length, verification: verification(),
      },
    ]), true;
  }
  if ((m = path.match(/^\/admin\/tourism\/partners\/([^/]+)\/verification$/)) && method === "POST") {
    store.log.push({ op: "verify", body });
    if (body.verified) Object.assign(store.partner, { verifiedAt: now(), verificationRequestedAt: null, verificationNote: body.note ?? null });
    else Object.assign(store.partner, { verifiedAt: null, verificationRequestedAt: null, verificationNote: body.note });
    return send(200, { success: true, state: verificationState(store.partner) }), true;
  }
  if ((m = path.match(/^\/admin\/tourism\/partners\/([^/]+)\/documents\/([^/]+)$/))) {
    const d = store.documents.find((x) => x.id === m[2]);
    if (!d) return send(404, { statusCode: 404, message: "Document not found." }), true;
    res.writeHead(200, { "content-type": "application/pdf", "content-disposition": 'inline; filename="hotel_ratna-gst.pdf"' });
    res.end("%PDF-1.4 mock document");
    return true;
  }
  if (path === "/admin/tourism/reviews") return send(200, store.reviews.map(managedReview)), true;
  if ((m = path.match(/^\/admin\/tourism\/reviews\/([^/]+)\/visibility$/)) && method === "POST") {
    const r = store.reviews.find((x) => x.id === m[1]);
    if (!r) return send(404, { statusCode: 404, message: "Review not found." }), true;
    Object.assign(r, { hidden: body.hidden, hiddenReason: body.hidden ? body.reason : null });
    return send(200, { success: true }), true;
  }
  return false;
}

resetTourism();
