"use server";

import { revalidatePath, updateTag } from "next/cache";
import {
  api,
  CONTENT_CACHE_TAG,
  type ApiTourismBookingRequest,
  type ApiTourismGuestBooking,
  type ApiTourismOrder,
  type ApiTourismOwnerPackage,
  type ApiTourismPackageInput,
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
const ADMIN = "/admin/tourism";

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
  return call((ctx) => api.tourism.createPackage(input, ctx), "We could not save this package.", [PARTNER_PACKAGES]);
}

export async function updateTourismPackageAction(id: string, input: Partial<ApiTourismPackageInput>): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.updatePackage(id, input, ctx), "We could not save this package.", [PARTNER_PACKAGES], true);
}

export async function submitTourismPackageAction(id: string): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.submitPackage(id, ctx), "We could not submit this package.", [PARTNER_PACKAGES]);
}

export async function withdrawTourismPackageAction(id: string): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.withdrawPackage(id, ctx), "We could not withdraw this package.", [PARTNER_PACKAGES], true);
}

export async function deleteTourismPackageAction(id: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.deletePackage(id, ctx), "We could not delete this package.", [PARTNER_PACKAGES]);
}

/** Photo uploads go through /api/tourism/packages/[id]/photo; this refreshes the pages afterwards. */
export async function tourismPhotoChangedAction(): Promise<ActionResult> {
  if (!(await authContext())) return { success: false, error: SIGNED_OUT };
  updateTag(CONTENT_CACHE_TAG);
  revalidatePath(PARTNER_PACKAGES);
  return { success: true };
}

export async function acceptTourismBookingAction(id: string, note?: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.acceptBooking(id, note?.trim() || undefined, ctx), "We could not accept this request.", [PARTNER_BOOKINGS]);
}

export async function declineTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.declineBooking(id, reason, ctx), "We could not decline this request.", [PARTNER_BOOKINGS]);
}

export async function markTourismArrivalAction(id: string, outcome: "CHECKED_IN" | "NO_SHOW"): Promise<ActionResult<{ success: boolean }>> {
  return call(
    (ctx) => (outcome === "CHECKED_IN" ? api.tourism.checkInBooking(id, ctx) : api.tourism.noShowBooking(id, ctx)),
    "We could not update this booking.",
    [PARTNER_BOOKINGS],
  );
}

export async function partnerCancelTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.partnerCancelBooking(id, reason, ctx), "We could not cancel this booking.", [PARTNER_BOOKINGS]);
}

// ------------------------------------------------------------------ staff

export async function reviewTourismPackageAction(id: string, decision: "approve" | "reject" | "hide", note?: string): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.reviewPackage(id, decision, note?.trim() || undefined, ctx), "We could not save the decision.", [ADMIN], true);
}

export async function featureTourismPackageAction(id: string, featured: boolean): Promise<ActionResult<ApiTourismOwnerPackage>> {
  return call((ctx) => api.tourism.featurePackage(id, featured, ctx), "We could not update this package.", [ADMIN], true);
}

export async function adminDeleteTourismPackageAction(id: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.adminDeletePackage(id, ctx), "We could not delete this package.", [ADMIN], true);
}

export async function adminCancelTourismBookingAction(id: string, reason: string): Promise<ActionResult<{ success: boolean; refundDue: boolean }>> {
  return call((ctx) => api.tourism.adminCancelBooking(id, reason, ctx), "We could not cancel this booking.", [ADMIN]);
}

export async function markTourismRefundedAction(id: string, reference: string, note?: string): Promise<ActionResult<{ success: boolean }>> {
  return call((ctx) => api.tourism.markRefunded(id, { reference: reference.trim(), ...(note?.trim() ? { note: note.trim() } : {}) }, ctx), "We could not record the refund.", [ADMIN]);
}
