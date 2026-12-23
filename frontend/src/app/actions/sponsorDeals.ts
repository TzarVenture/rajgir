"use server";

import { revalidatePath } from "next/cache";
import {
  api,
  type ApiSponsorDeliverable,
  type ApiSponsorDeliverableInput,
  type ApiSponsorDeliverableStatus,
  type ApiSponsorMessage,
  type ApiSponsorMessageTopic,
  type ApiSponsorOrder,
  type ApiSponsorPayment,
  type ApiSponsorTerms,
  type ApiSponsorVerifyResult,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isCheckoutResponse } from "@/lib/payments";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Sponsor deal actions for both portals. They only forward the request as the signed-in user: the API decides who may
 * do what (the sponsor, staff), validates everything and keeps the history. Every change refreshes both sides, so the
 * sponsor's pages and the admin pages always show the same state.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";
const SPONSOR = "/dashboard/sponsor";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath(SPONSOR, "layout");
  revalidatePath("/admin", "layout");
  return { success: true, data: res.data };
}

// ---------- Sponsor portal ----------

export async function sendSponsorMessageAction(body: string, topic?: ApiSponsorMessageTopic, refId?: string): Promise<ActionResult<ApiSponsorMessage>> {
  return call((ctx) => api.partners.sponsorMessage({ body, ...(topic ? { topic } : {}), ...(refId ? { refId } : {}) }, ctx), "Could not send your message.");
}

export async function acceptSponsorTermsAction(termsId: string, note?: string) {
  return call((ctx) => api.partners.acceptSponsorTerms(termsId, note?.trim() || undefined, ctx), "Could not accept the terms.");
}

export async function requestSponsorTermsChangesAction(termsId: string, note: string) {
  return call((ctx) => api.partners.requestSponsorTermsChanges(termsId, note, ctx), "Could not send your request.");
}

export async function sponsorUpdateDeliverableAction(
  id: string,
  payload: { status?: ApiSponsorDeliverableStatus; proofUrl?: string; version?: string },
): Promise<ActionResult<ApiSponsorDeliverable>> {
  return call((ctx) => api.partners.sponsorUpdateDeliverable(id, payload, ctx), "Could not update the item.");
}

export async function appealSponsorItemAction(kind: "offer" | "giveaway", id: string, reason: string) {
  return call((ctx) => api.partners.appealSponsorItem(kind, id, reason, ctx), "Could not send your request.");
}

export async function startSponsorPaymentAction(paymentId: string): Promise<ActionResult<ApiSponsorOrder>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.payments.createSponsorOrder(paymentId, ctx);
  return res.success && res.data ? { success: true, data: res.data } : { success: false, error: res.error ?? "We could not start the payment." };
}

export async function confirmSponsorPaymentAction(raw: unknown): Promise<ActionResult<ApiSponsorVerifyResult>> {
  if (!isCheckoutResponse(raw)) return { success: false, error: "The payment details were incomplete." };
  const payload = { razorpay_order_id: raw.razorpay_order_id, razorpay_payment_id: raw.razorpay_payment_id, razorpay_signature: raw.razorpay_signature };
  return call((ctx) => api.payments.verifySponsorPayment(payload, ctx), "We could not confirm your payment yet.");
}

// ---------- Admin console ----------

export async function staffSponsorMessageAction(sponsorId: string, body: string, internal: boolean): Promise<ActionResult<ApiSponsorMessage>> {
  return call((ctx) => api.admin.sponsorMessage(sponsorId, { body, internal }, ctx), "Could not send the message.");
}

export async function sendSponsorTermsAction(
  sponsorId: string,
  payload: { tier: string; amountInr: number; inclusions: string; paymentTerms?: string },
): Promise<ActionResult<ApiSponsorTerms>> {
  return call((ctx) => api.admin.sendSponsorTerms(sponsorId, payload, ctx), "Could not send the terms.");
}

export async function withdrawSponsorTermsAction(termsId: string) {
  return call((ctx) => api.admin.withdrawSponsorTerms(termsId, ctx), "Could not withdraw the terms.");
}

export async function releaseSponsorPaymentAction(
  sponsorId: string,
  payload: { title: string; amountInr: number; dueDate?: string; note?: string },
): Promise<ActionResult<ApiSponsorPayment>> {
  return call((ctx) => api.admin.releaseSponsorPayment(sponsorId, payload, ctx), "Could not request the payment.");
}

export async function updateSponsorPaymentAction(
  paymentId: string,
  payload: { title?: string; amountInr?: number; dueDate?: string; note?: string; version?: string },
): Promise<ActionResult<ApiSponsorPayment>> {
  return call((ctx) => api.admin.updateSponsorPayment(paymentId, payload, ctx), "Could not update the payment request.");
}

export async function cancelSponsorPaymentAction(paymentId: string, reason: string, version?: string): Promise<ActionResult<ApiSponsorPayment>> {
  return call((ctx) => api.admin.cancelSponsorPayment(paymentId, { reason, ...(version ? { version } : {}) }, ctx), "Could not cancel the payment request.");
}

export async function createSponsorDeliverableAction(sponsorId: string, payload: ApiSponsorDeliverableInput): Promise<ActionResult<ApiSponsorDeliverable>> {
  return call((ctx) => api.admin.createSponsorDeliverable(sponsorId, payload, ctx), "Could not add the item.");
}

export async function updateSponsorDeliverableAction(
  itemId: string,
  payload: Partial<ApiSponsorDeliverableInput> & { version?: string },
): Promise<ActionResult<ApiSponsorDeliverable>> {
  return call((ctx) => api.admin.updateSponsorDeliverable(itemId, payload, ctx), "Could not update the item.");
}

export async function deleteSponsorDeliverableAction(itemId: string) {
  return call((ctx) => api.admin.deleteSponsorDeliverable(itemId, ctx), "Could not remove the item.");
}

/** Approve, reject or (sponsors only) mark an application "in discussion", with an optional note to the applicant. */
export async function reviewSponsorApplicationAction(sponsorId: string, decision: "approve" | "reject" | "discuss", note?: string) {
  return call((ctx) => api.admin.reviewApplication("sponsor", sponsorId, decision, ctx, note?.trim() || undefined), "Could not save the decision.");
}

export async function reviewSponsorItemAction(kind: "offer" | "giveaway", id: string, decision: "approve" | "discuss" | "reject", note: string | undefined, version: string) {
  const payload = { decision, ...(note?.trim() ? { note: note.trim() } : {}), version };
  return call(
    (ctx) => (kind === "offer" ? api.admin.reviewSponsorOffer(id, payload, ctx) : api.admin.reviewSponsorGiveaway(id, { ...payload, ...(decision === "approve" ? { isActive: true } : {}) }, ctx)),
    "Could not save the decision.",
  );
}
