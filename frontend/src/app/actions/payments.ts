"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiPaymentOrder } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isCheckoutResponse } from "@/lib/payments";

export type StartPaymentResult =
  | { ok: true; order: ApiPaymentOrder }
  | { ok: false; error: string; alreadyPaid?: boolean };

/** Asks the API for the Razorpay order of the race being paid for (the amount is decided there). */
export async function startRunnerPayment(checkoutId?: string): Promise<StartPaymentResult> {
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  const res = await api.payments.createRunnerOrder(ctx, checkoutId);
  if (res.success && res.data) return { ok: true, order: res.data };
  if (res.statusCode === 409 && res.code !== "CATEGORY_FULL") return { ok: false, error: res.error ?? "This race is already paid for.", alreadyPaid: true };
  return { ok: false, error: res.error ?? "We could not start the payment. Please try again." };
}

export type ConfirmPaymentResult = { ok: true; registrationNumber: string } | { ok: false; error: string };

/** Sends what Checkout returned; the API verifies the signature before anything is confirmed. */
export async function confirmRunnerPayment(raw: unknown): Promise<ConfirmPaymentResult> {
  if (!isCheckoutResponse(raw)) return { ok: false, error: "The payment details were incomplete." };
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  const res = await api.payments.verifyRunnerPayment(
    { razorpay_order_id: raw.razorpay_order_id, razorpay_payment_id: raw.razorpay_payment_id, razorpay_signature: raw.razorpay_signature },
    ctx,
  );
  if (!res.success || !res.data) return { ok: false, error: res.error ?? "We could not confirm your payment yet." };

  // The dashboard, bib pass and invoice all depend on the payment status.
  revalidatePath("/dashboard", "layout");
  return { ok: true, registrationNumber: res.data.registrationNumber };
}

export type StartVendorStallPaymentResult =
  | { ok: true; order: import("@/lib/api").ApiVendorStallOrder }
  | { ok: false; error: string };

export async function startVendorStallPayment(stallId: string): Promise<StartVendorStallPaymentResult> {
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  const res = await api.payments.createVendorStallOrder(stallId, ctx);
  if (res.success && res.data) return { ok: true, order: res.data };
  return { ok: false, error: res.error ?? "We could not start stall payment. Please try again." };
}

export type ConfirmVendorStallPaymentResult =
  | { ok: true; status: "CONFIRMED" | "REFUND_DUE"; stallNumber: string; expoZone: string; message: string | null }
  | { ok: false; error: string };

export async function confirmVendorStallPayment(raw: unknown): Promise<ConfirmVendorStallPaymentResult> {
  if (!isCheckoutResponse(raw)) return { ok: false, error: "The payment details were incomplete." };
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  const res = await api.payments.verifyVendorStallPayment(
    { razorpay_order_id: raw.razorpay_order_id, razorpay_payment_id: raw.razorpay_payment_id, razorpay_signature: raw.razorpay_signature },
    ctx,
  );
  if (!res.success || !res.data) return { ok: false, error: res.error ?? "We could not confirm your stall payment yet." };

  revalidatePath("/dashboard/vendor", "layout");
  return { ok: true, status: res.data.status, stallNumber: res.data.stallNumber, expoZone: res.data.expoZone, message: res.data.message };
}

export async function startGroupPayment(payload: {
  registrationIds?: string[];
  draftUserIds?: string[];
  raceCategoryId?: string;
}): Promise<
  | {
      ok: true;
      order: {
        orderId: string;
        amountPaise: number;
        currency: string;
        keyId: string;
        runnerCount: number;
        receipt: string;
        prefill: { name: string; email: string; contact: string };
      };
    }
  | { ok: false; error: string }
> {
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const res = await api.payments.createGroupOrder(payload, ctx);
  if (res.success && res.data) return { ok: true, order: res.data };
  return { ok: false, error: res.error ?? "Could not start bulk payment." };
}

export async function confirmGroupPayment(raw: unknown): Promise<
  | { ok: true; status: "CONFIRMED" | "REFUND_DUE"; confirmedCount: number; bibsAssigned: number; reason?: string }
  | { ok: false; error: string }
> {
  if (!isCheckoutResponse(raw)) return { ok: false, error: "The payment details were incomplete." };
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const res = await api.payments.verifyGroupPayment(
    { razorpay_order_id: raw.razorpay_order_id, razorpay_payment_id: raw.razorpay_payment_id, razorpay_signature: raw.razorpay_signature },
    ctx,
  );
  if (!res.success || !res.data) return { ok: false, error: res.error ?? "Could not confirm bulk payment yet." };
  revalidatePath("/dashboard", "layout");
  return {
    ok: true,
    status: res.data.status,
    confirmedCount: res.data.confirmedCount,
    bibsAssigned: res.data.bibsAssigned,
    reason: res.data.reason,
  };
}

export async function cancelGroupOrderAction(orderId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await authContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const res = await api.payments.cancelGroupOrder(orderId, ctx);
  if (!res.success) return { ok: false, error: res.error ?? "Could not cancel open payment order." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
