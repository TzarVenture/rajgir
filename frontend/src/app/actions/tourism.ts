"use server";

import { revalidatePath, updateTag } from "next/cache";
import {
  api,
  CONTENT_CACHE_TAG,
  type ApiTourismAdminBooking,
  type ApiTourismBookingEdit,
  type ApiTourismBookingRequest,
  type ApiTourismGuestBooking,
  type ApiTourismOrder,
  type ApiTourismOwnReview,
  type ApiTourismOwnerPackage,
  type ApiTourismPackageInput,
  type ApiTourismPackageReport,
  type ApiTourismPackageReportAction,
  type ApiTourismPackageReportCategory,
  type ApiTourismPartnerDetails,
  type ApiTourismReportAction,
  type ApiTourismReportResult,
  type ApiTourismReviewReply,
  type ApiTourismVerifyResult,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isCheckoutResponse } from "@/lib/payments";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Tourism marketplace actions. Each one only forwards the request as the signed-in user: the NestJS API checks who
 * may do what (guest, the owning partner, staff), validates everything and decides prices.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string, paths: string[], publicChanged = false): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  if (publicChanged) updateTag(CONTENT_CACHE_TAG);
  for (const p of paths) revalidatePath(p);
  return { success: true, data: res.data };
}

const PARTNER_PACKAGES = "/dashboard/tourism/packages";
const PARTNER_BOOKINGS = "/dashboard/tourism/bookings";
const TRIPS = "/trips";
/** Every staff page that shows tourism data, so a change by anyone shows up on all of them. */
const ADMIN = "/admin/tourism";
const ADMIN_BOOKINGS = "/admin/bookings";
const ADMIN_TOURISM = [ADMIN, "/admin/tourism/verification", "/admin/tourism/reviews", "/admin/tourism/partners", ADMIN_BOOKINGS];

// ------------------------------------------------------------------ guests

export async function requestTourismBookingAction(input: ApiTourismBookingRequest): Promise<ActionResult<ApiTourismGuestBooking>> {
  return call((ctx) => api.tourism.createBooking(input, ctx), "We could not send your request. Please try again.", [TRIPS, `/tourism/${input.packageId}`]);
}

export async function cancelMyTourismBookingAction(id: string, note?: string): Promise<ActionResult<{ success: boolean; refundDue: boolean }>> {
  return call((ctx) => api.tourism.cancelMyBooking(id, note?.trim() || undefined, ctx), "We could not cancel this booking.", [TRIPS]);
}

export async function startTourismPaymentAction(bookingId: string): Promise<ActionResult<ApiTourismOrder>> {
  return call((ctx) => api.payments.createTourismOrder(bookingId, ctx), "We could not start the payment. Please try again.", []);
}

export async function confirmTourismPaymentAction(raw: unknown): Promise<ActionResult<ApiTourismVerifyResult>> {
  if (!isCheckoutResponse(raw)) return { success: false, error: "The payment details were incomplete." };
  const payload = { razorpay_order_id: raw.razorpay_order_id, razorpay_payment_id: raw.razorpay_payment_id, razorpay_signature: raw.razorpay_signature };
  return call((ctx) => api.payments.verifyTourismPayment(payload, ctx), "We could not confirm your payment yet.", [TRIPS]);
}

// ------------------------------------------------------------------ partners

export async function createTourismPackageAction(input: ApiTourismPackageInput): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.createPackage(input, ctx), "We could not save this package.", [PARTNER_PACKAGES, ADMIN]);
}

export async function updateTourismPackageAction(id: string, input: Partial<ApiTourismPackageInput> & { version?: string }): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.updatePackage(id, input, ctx), "We could not save this package.", [PARTNER_PACKAGES, ADMIN], true);
}

export async function submitTourismPackageAction(id: string): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.submitPackage(id, ctx), "We could not submit this package.", [PARTNER_PACKAGES, ADMIN]);
}

export async function withdrawTourismPackageAction(id: string): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.withdrawPackage(id, ctx), "We could not withdraw this package.", [PARTNER_PACKAGES, ADMIN], true);
}

export async function deleteTourismPackageAction(id: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.deletePackage(id, ctx), "We could not delete this package.", [PARTNER_PACKAGES, ...ADMIN_TOURISM], true);
}

/** Photo uploads go through /api/tourism/packages/[id]/photo; this refreshes the pages afterwards. */
export async function tourismPhotoChangedAction(): Promise<ActionResult> {
  if (!(await authContext())) return { success: false, error: SIGNED_OUT };
  updateTag(CONTENT_CACHE_TAG);
  revalidatePath(PARTNER_PACKAGES);
  for (const p of ADMIN_TOURISM) revalidatePath(p);
  return { success: true };
}

export async function acceptTourismBookingAction(id: string, note?: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.acceptBooking(id, note?.trim() || undefined, ctx), "We could not accept this request.", [PARTNER_BOOKINGS, ADMIN_BOOKINGS]);
}

export async function declineTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.declineBooking(id, reason, ctx), "We could not decline this request.", [PARTNER_BOOKINGS, ADMIN_BOOKINGS]);
}

export async function markTourismArrivalAction(id: string, outcome: "CHECKED_IN" | "NO_SHOW"): Promise<ActionResult<{ success: boolean }>> {
  return call(
    (ctx) => (outcome === "CHECKED_IN" ? api.tourism.checkInBooking(id, ctx) : api.tourism.noShowBooking(id, ctx)),
    "We could not update this booking.",
    [PARTNER_BOOKINGS, ADMIN_BOOKINGS],
  );
}

export async function partnerCancelTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.partnerCancelBooking(id, reason, ctx), "We could not cancel this booking.", [PARTNER_BOOKINGS, ADMIN_BOOKINGS]);
}

// ------------------------------------------------------------------ staff

export async function reviewTourismPackageAction(
  id: string,
  decision: "approve" | "reject" | "hide",
  note?: string,
  version?: string,
): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.reviewPackage(id, decision, note?.trim() || undefined, version, ctx), "We could not save the decision.", [ADMIN, PARTNER_PACKAGES], true);
}

export async function featureTourismPackageAction(id: string, featured: boolean): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.featurePackage(id, featured, ctx), "We could not update this package.", [ADMIN, PARTNER_PACKAGES], true);
}

export async function adminDeleteTourismPackageAction(id: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.adminDeletePackage(id, ctx), "We could not delete this package.", [ADMIN, PARTNER_PACKAGES], true);
}

export async function adminCancelTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean; refundDue: boolean }>> {
  return call((ctx) => api.tourism.adminCancelBooking(id, reason, ctx), "We could not cancel this booking.", [ADMIN_BOOKINGS, ADMIN, PARTNER_BOOKINGS, TRIPS]);
}

export async function markTourismRefundedAction(id: string, reference: string, note?: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.markRefunded(id, { reference: reference.trim(), ...(note?.trim() ? { note: note.trim() } : {}) }, ctx), "We could not record the refund.", [ADMIN_BOOKINGS, TRIPS]);
}

export async function adminUpdateTourismPackageAction(
  id: string,
  input: Partial<ApiTourismPackageInput> & { reason: string; version?: string },
): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.adminUpdatePackage(id, input, ctx), "We could not save this package.", [ADMIN, PARTNER_PACKAGES], true);
}

export async function adminEditTourismBookingAction(id: string, input: ApiTourismBookingEdit): Promise<ActionResult<ApiTourismAdminBooking>> {
  return call((ctx) => api.tourism.adminEditBooking(id, input, ctx), "We could not update this booking.", [ADMIN_BOOKINGS, PARTNER_BOOKINGS, TRIPS]);
}

export async function adminVerifyTourismPartnerAction(id: string, verified: boolean, note?: string): Promise<ActionResult<{ success: boolean; state: string }>> {
  return call(
    (ctx) => api.tourism.adminVerifyPartner(id, { verified, ...(note?.trim() ? { note: note.trim() } : {}) }, ctx),
    "We could not save the verification.",
    ["/admin/tourism/verification", PARTNER_PROFILE],
    true,
  );
}

export async function adminSetTourismReviewHiddenAction(id: string, hidden: boolean, reason?: string): Promise<ActionResult<{ success: boolean }>> {
  return reviewCall((ctx) => api.tourism.adminSetReviewHidden(id, hidden, reason?.trim() || undefined, ctx), "We could not update this review.");
}

// ------------------------------------------------------------------ partner details, verification, reviews

const PARTNER_PROFILE = "/dashboard/tourism/profile";
const PARTNER_REVIEWS = "/dashboard/tourism/reviews";

export async function updateTourismPartnerDetailsAction(input: {
  amenities?: string[];
  latitude?: number | null;
  longitude?: number | null;
}): Promise<ActionResult<ApiTourismPartnerDetails>> {
  return call((ctx) => api.tourism.updatePartnerDetails(input, ctx), "We could not save your details.", [PARTNER_PROFILE], true);
}

export async function removeTourismDocumentAction(docId: string): Promise<ActionResult<ApiTourismPartnerDetails>> {
  return call((ctx) => api.tourism.removePartnerDocument(docId, ctx), "We could not remove this document.", [PARTNER_PROFILE]);
}

export async function requestTourismVerificationAction(): Promise<ActionResult<ApiTourismPartnerDetails>> {
  return call((ctx) => api.tourism.requestVerification(ctx), "We could not send the request.", [PARTNER_PROFILE, "/admin/tourism/verification"]);
}

/** Document uploads go through /api/tourism/partner/documents; this refreshes the page afterwards. */
export async function tourismDocumentChangedAction(): Promise<ActionResult> {
  if (!(await authContext())) return { success: false, error: SIGNED_OUT };
  revalidatePath(PARTNER_PROFILE);
  return { success: true };
}

export async function reviewTourismBookingAction(id: string, rating: number, comment?: string): Promise<ActionResult<ApiTourismOwnReview>> {
  return reviewCall((ctx) => api.tourism.reviewBooking(id, { rating, ...(comment?.trim() ? { comment: comment.trim() } : {}) }, ctx), "We could not save your review.");
}

/**
 * Reviews and their conversation appear on the offer page, the hotel page, My trips, the partner's Reviews page and
 * the staff review and report pages: any change refreshes all of them, so nobody sees an old copy.
 */
async function reviewCall<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string): Promise<ActionResult<T>> {
  const res = await call(fn, fallback, [TRIPS, PARTNER_REVIEWS, "/admin/tourism/reviews", "/admin/moderation-reports"], true);
  if (res.success) {
    revalidatePath("/tourism/[id]", "page");
    revalidatePath("/tourism/hotel/[id]", "page");
  }
  return res;
}

export async function addReviewReplyAction(reviewId: string, body: string): Promise<ActionResult<ApiTourismReviewReply>> {
  return reviewCall((ctx) => api.tourism.addReviewReply(reviewId, body.trim(), ctx), "We could not post your reply.");
}

export async function updateReplyAction(replyId: string, body: string): Promise<ActionResult<ApiTourismReviewReply>> {
  return reviewCall((ctx) => api.tourism.updateReply(replyId, body.trim(), ctx), "We could not update your reply.");
}

export async function deleteReviewAction(reviewId: string): Promise<ActionResult<{ success: boolean }>> {
  return reviewCall((ctx) => api.tourism.deleteReview(reviewId, ctx), "We could not delete this review.");
}

export async function deleteReplyAction(replyId: string): Promise<ActionResult<{ success: boolean }>> {
  return reviewCall((ctx) => api.tourism.deleteReply(replyId, ctx), "We could not delete this reply.");
}

export async function reportReviewAction(reviewId: string, reason: string): Promise<ActionResult<ApiTourismReportResult>> {
  return call((ctx) => api.tourism.reportReview(reviewId, reason.trim(), ctx), "We could not send the report.", ["/admin/tourism/reviews", "/admin/moderation-reports"]);
}

export async function reportReplyAction(replyId: string, reason: string): Promise<ActionResult<ApiTourismReportResult>> {
  return call((ctx) => api.tourism.reportReply(replyId, reason.trim(), ctx), "We could not send the report.", ["/admin/tourism/reviews", "/admin/moderation-reports"]);
}

export async function adminDeleteReviewAction(reviewId: string): Promise<ActionResult<{ success: boolean }>> {
  return reviewCall((ctx) => api.tourism.adminDeleteReview(reviewId, ctx), "We could not delete this review.");
}

export async function adminDeleteReplyAction(replyId: string): Promise<ActionResult<{ success: boolean }>> {
  return reviewCall((ctx) => api.tourism.adminDeleteReply(replyId, ctx), "We could not delete this reply.");
}

/** Closes a report; with an action, hides or deletes the reported content in the same step. */
export async function adminResolveReportAction(
  reportId: string,
  input: { status: "RESOLVED" | "DISMISSED"; action?: ApiTourismReportAction; note?: string },
): Promise<ActionResult<{ success: boolean; action: string; closed: number }>> {
  return reviewCall(
    (ctx) => api.tourism.adminResolveReport(reportId, { ...input, ...(input.note?.trim() ? { note: input.note.trim() } : { note: undefined }) }, ctx),
    "We could not update the report.",
  );
}

// ------------------------------------------------------------------ package reports (full CRUD)

const PACKAGE_REPORT_PATHS = [TRIPS, "/admin/moderation-reports", "/admin/tourism", PARTNER_PACKAGES];

export async function createPackageReportAction(
  packageId: string,
  input: { category: ApiTourismPackageReportCategory; reason: string },
): Promise<ActionResult<{ success: boolean; alreadyReported: boolean; report: ApiTourismPackageReport }>> {
  const res = await call(
    (ctx) => api.tourism.createPackageReport(packageId, { category: input.category, reason: input.reason.trim() }, ctx),
    "We could not submit your report.",
    [...PACKAGE_REPORT_PATHS, `/tourism/${packageId}`],
  );
  return res;
}

export async function updateMyPackageReportAction(
  reportId: string,
  input: { category?: ApiTourismPackageReportCategory; reason?: string },
  packageId?: string | null,
): Promise<ActionResult<ApiTourismPackageReport>> {
  return call(
    (ctx) => api.tourism.updateMyPackageReport(reportId, { ...input, ...(input.reason !== undefined ? { reason: input.reason.trim() } : {}) }, ctx),
    "We could not update your report.",
    [...PACKAGE_REPORT_PATHS, ...(packageId ? [`/tourism/${packageId}`] : [])],
  );
}

export async function deleteMyPackageReportAction(
  reportId: string,
  packageId?: string | null,
): Promise<ActionResult<{ success: boolean }>> {
  return call(
    (ctx) => api.tourism.deleteMyPackageReport(reportId, ctx),
    "We could not delete your report.",
    [...PACKAGE_REPORT_PATHS, ...(packageId ? [`/tourism/${packageId}`] : [])],
  );
}

export async function adminResolvePackageReportAction(
  reportId: string,
  input: { status: "RESOLVED" | "DISMISSED"; action?: ApiTourismPackageReportAction; note?: string },
): Promise<ActionResult<{ success: boolean; action: string; closed: number }>> {
  return call(
    (ctx) => api.tourism.adminResolvePackageReport(reportId, { ...input, ...(input.note?.trim() ? { note: input.note.trim() } : {}) }, ctx),
    "We could not update this package report.",
    PACKAGE_REPORT_PATHS,
    true,
  );
}

export async function adminDeletePackageReportAction(reportId: string): Promise<ActionResult<{ success: boolean }>> {
  return call(
    (ctx) => api.tourism.adminDeletePackageReport(reportId, ctx),
    "We could not delete this package report.",
    PACKAGE_REPORT_PATHS,
  );
}
