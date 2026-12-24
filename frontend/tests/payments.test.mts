import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PAY_PAGE, buildCheckoutOptions, isCheckoutResponse, isPaid } from "@/lib/payments";
import type { ApiPaymentOrder } from "@/lib/api";

const order: ApiPaymentOrder = {
  orderId: "order_abc",
  amountPaise: 99_900,
  currency: "INR",
  keyId: "rzp_test_123",
  checkoutId: "7d1f0c3a-0000-4000-8000-000000000001",
  distance: "10 KM",
  prefill: { name: "Asha Runner", email: "asha@example.com", contact: "9876543210" },
};

describe("payment status", () => {
  it("only CONFIRMED counts as paid", () => {
    assert.equal(isPaid("CONFIRMED"), true);
    for (const v of ["PENDING", "", "confirmed", "REFUNDED", null, undefined]) assert.equal(isPaid(v), false, String(v));
  });

  it("the pay page lives under the runner registration route", () => {
    assert.equal(PAY_PAGE, "/register/runner/pay");
  });
});

describe("Razorpay checkout options", () => {
  it("passes the server's order, amount and key through unchanged", () => {
    const opts = buildCheckoutOptions(order, { onSuccess: () => undefined, onDismiss: () => undefined });
    assert.equal(opts.key, "rzp_test_123");
    assert.equal(opts.order_id, "order_abc");
    assert.equal(opts.amount, 99_900);
    assert.equal(opts.currency, "INR");
    assert.equal(opts.name, "Rajgir Marathon");
    assert.match(opts.description, /10 KM/);
    assert.deepEqual(opts.prefill, order.prefill);
    assert.equal(opts.theme.color, "#E31B23");
  });

  it("wires the success and dismiss callbacks", () => {
    const seen: string[] = [];
    const opts = buildCheckoutOptions(order, {
      onSuccess: (r) => seen.push(`ok:${r.razorpay_payment_id}`),
      onDismiss: () => seen.push("dismissed"),
    });
    opts.handler({ razorpay_order_id: "order_abc", razorpay_payment_id: "pay_1", razorpay_signature: "sig" });
    opts.modal.ondismiss();
    assert.deepEqual(seen, ["ok:pay_1", "dismissed"]);
  });

  it("never contains a secret", () => {
    const json = JSON.stringify(buildCheckoutOptions(order, { onSuccess: () => undefined, onDismiss: () => undefined }));
    assert.ok(!/secret/i.test(json));
  });
});

describe("checkout response validation", () => {
  it("accepts the three signed fields", () => {
    assert.equal(isCheckoutResponse({ razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "s" }), true);
  });

  it("rejects missing, empty or non-string fields and non-objects", () => {
    assert.equal(isCheckoutResponse({ razorpay_order_id: "o", razorpay_payment_id: "p" }), false);
    assert.equal(isCheckoutResponse({ razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "" }), false);
    assert.equal(isCheckoutResponse({ razorpay_order_id: "o", razorpay_payment_id: 5, razorpay_signature: "s" }), false);
    for (const v of [null, undefined, "x", 1, []]) assert.equal(isCheckoutResponse(v), false);
  });
});
