import type { ApiPaymentOrder } from "@/lib/api";

/** Where a runner with an unpaid registration goes to pay. */
export const PAY_PAGE = "/register/runner/pay";

/** Where a runner who registered with "choose my race later" picks their race (then pays as usual). */
export const RUNNER_CHOOSE_RACE_PAGE = "/dashboard/runner/race";

/** Only CONFIRMED means paid. PENDING, anything else and a missing status all mean "not paid yet". */
export const isPaid = (paymentStatus?: string | null): boolean => paymentStatus === "CONFIRMED";

/** What Razorpay Checkout returns to the browser after a successful payment. */
export interface CheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface CheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: CheckoutResponse) => void;
  modal: { ondismiss: () => void };
}

/** The options object for `new Razorpay(options)`. Pure, so it is unit-tested. */
export function buildCheckoutOptions(
  order: ApiPaymentOrder,
  handlers: { onSuccess: (response: CheckoutResponse) => void; onDismiss: () => void },
): CheckoutOptions {
  return {
    key: order.keyId,
    amount: order.amountPaise,
    currency: order.currency,
    name: "Rajgir Marathon",
    description: `Registration ${order.registrationNumber}`,
    order_id: order.orderId,
    prefill: order.prefill,
    theme: { color: "#E31B23" },
    handler: handlers.onSuccess,
    modal: { ondismiss: handlers.onDismiss },
  };
}

/** True when `value` looks like what Checkout hands back (used to validate before calling the server). */
export function isCheckoutResponse(value: unknown): value is CheckoutResponse {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return ["razorpay_order_id", "razorpay_payment_id", "razorpay_signature"].every((k) => typeof v[k] === "string" && (v[k] as string).length > 0);
}
