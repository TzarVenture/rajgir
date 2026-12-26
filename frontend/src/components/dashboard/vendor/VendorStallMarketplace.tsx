"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCheck, LuCreditCard, LuMapPin, LuStore } from "react-icons/lu";
import { confirmVendorStallPayment, startVendorStallPayment } from "@/app/actions/payments";
import type { ApiExpoStall, ApiVendorStallsResponse } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import { PRODUCT_LIST_STATUS_LABEL, STALL_HOLD_LABEL, vendorCategoryLabel } from "@/lib/vendors";
import { Badge, Button, ChoiceChip, Notice } from "@/components/ui";

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-razorpay-checkout]");
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(true), { once: true });
    script.addEventListener("error", () => resolve(false), { once: true });
    if (!existing) {
      script.src = CHECKOUT_SRC;
      script.async = true;
      script.dataset.razorpayCheckout = "true";
      document.body.appendChild(script);
    }
  });
}

type Filter = "eligible" | "size" | "all";

/**
 * The vendor's stall marketplace. The API decides everything (eligibility, holds, price); this only shows it and runs
 * Razorpay Checkout. A payment that could not be used (stall lost meanwhile) comes back as REFUND_DUE, not an error.
 */
export function VendorStallMarketplace({ data }: { data: ApiVendorStallsResponse }) {
  const router = useRouter();
  const [activeStallId, setActiveStallId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning"; title: string; text: string } | null>(null);
  const [filter, setFilter] = useState<Filter>("eligible");
  const busy = useRef(false);

  const { vendorStatus, allocatedStall, availableStalls, vendor } = data;
  const fssaiMissing = Boolean(vendor?.isFood && !vendor.fssaiNumber);
  // Payment opens once the organisers approve the product list (older API responses without the field are not blocked).
  const productsStatus = vendor?.productsStatus;
  const productsBlocked = productsStatus !== undefined && productsStatus !== "APPROVED";
  const needsPower = Boolean(vendor?.electricPowerRequired);

  const shown = useMemo(
    () =>
      availableStalls.filter((s) =>
        filter === "all" ? true : filter === "size" ? s.eligible !== false && s.matchesRequestedSize : s.eligible !== false,
      ),
    [availableStalls, filter],
  );

  const reset = () => {
    busy.current = false;
    setActiveStallId(null);
  };

  const acquire = useCallback(
    async (stall: ApiExpoStall) => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      setNotice(null);
      setActiveStallId(stall.id);

      try {
        const started = await startVendorStallPayment(stall.id);
        if (!started.ok) {
          setError(started.error);
          reset();
          router.refresh(); // the stall may have been taken or held: show the current list
          return;
        }

        const loaded = await loadCheckoutScript();
        if (!loaded || !window.Razorpay) {
          setError("We could not open Razorpay Checkout. Check your connection or ad blocker and try again.");
          reset();
          return;
        }

        const { order } = started;
        const rzp = new window.Razorpay(
          buildCheckoutOptions(
            { ...order, description: `Stall ${order.stallNumber}` },
            {
              onSuccess: async (response) => {
                const confirmed = await confirmVendorStallPayment(response);
                reset();
                if (!confirmed.ok) {
                  setError(`${confirmed.error} If money was deducted, it is confirmed automatically within a few minutes — check Payments & Receipts.`);
                  return;
                }
                if (confirmed.status === "CONFIRMED") {
                  setNotice({ tone: "success", title: "Stall booked", text: `Stall ${confirmed.stallNumber} (${confirmed.expoZone}) is now locked for your business.` });
                } else {
                  setNotice({
                    tone: "warning",
                    title: "Payment received — refund on its way",
                    text: `${confirmed.message ?? "This stall could not be confirmed."} The organisers will refund it in full; track it under Payments & Receipts.`,
                  });
                }
                router.refresh();
              },
              onDismiss: reset,
            },
          ),
        );
        rzp.on("payment.failed", (evt) => {
          reset();
          setError(evt.error?.description ?? "Payment failed. Please try again.");
        });
        rzp.open();
      } catch {
        reset();
        setError("Could not start Razorpay checkout. Please try again.");
      }
    },
    [router],
  );

  if (allocatedStall || vendorStatus === "stall_allocated") {
    return (
      <div className="space-y-3">
        {notice ? (
          <Notice tone={notice.tone} title={notice.title}>
            {notice.text}
          </Notice>
        ) : null}
        <Notice tone="success" title="You already have a stall">
          <LuCheck className="mr-1 inline h-4 w-4" aria-hidden />
          {allocatedStall ? `Stall ${allocatedStall.stallNumber} (${allocatedStall.expoZone}) is booked for your business. ` : "Your stall has been allocated by the organisers. "}
          <Link href="/dashboard/vendor/stall" className="font-semibold underline">
            See move-in details
          </Link>
        </Notice>
      </div>
    );
  }

  if (vendorStatus === "pending") {
    return (
      <Notice tone="info" title="Application pending approval">
        Once the organisers approve your application, released stalls appear here and you can pay online to lock one.
      </Notice>
    );
  }

  if (vendorStatus === "rejected") {
    return (
      <Notice tone="error" title="Application not approved">
        Your vendor application was not approved. Please contact the expo desk if you have questions.
      </Notice>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <Notice tone="error" title="Could not complete stall booking">
          {error}
        </Notice>
      ) : null}
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}
      {productsBlocked ? (
        <Notice tone={productsStatus === "SUBMITTED" ? "info" : "warning"} title={productsStatus === "SUBMITTED" ? "Your product list is being reviewed" : "Get your product list approved first"}>
          {productsStatus === "SUBMITTED"
            ? "You can pay for a stall as soon as the organisers approve your list. Want to keep a stall meanwhile? Reserve it from My products."
            : `Product list: ${PRODUCT_LIST_STATUS_LABEL[productsStatus ?? "DRAFT"] ?? productsStatus}. Tell the organisers what you will sell and send the list for review; you can reserve a stall at the same time.`}{" "}
          <Link href="/dashboard/vendor/products" className="font-semibold underline">
            Open My products
          </Link>
        </Notice>
      ) : null}
      {fssaiMissing ? (
        <Notice tone="warning" title="FSSAI number needed first">
          Food and drink vendors must add their 14-digit FSSAI number before booking.{" "}
          <Link href="/dashboard/vendor/compliance" className="font-semibold underline">
            Open Compliance
          </Link>
        </Notice>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter stalls">
        <ChoiceChip selected={filter === "eligible"} onClick={() => setFilter("eligible")}>
          Open to my category
        </ChoiceChip>
        <ChoiceChip selected={filter === "size"} onClick={() => setFilter("size")}>
          My category &amp; requested size
        </ChoiceChip>
        <ChoiceChip selected={filter === "all"} onClick={() => setFilter("all")}>
          All released ({availableStalls.length})
        </ChoiceChip>
      </div>

      {shown.length === 0 ? (
        <Notice tone="info" title={availableStalls.length ? "No stalls match this filter" : "No stalls released yet"}>
          {availableStalls.length
            ? "Try another filter."
            : "The organisers have not released stalls yet, or every stall is booked. You will get a notification when new stalls are released."}
        </Notice>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((stall) => {
            const isPaying = activeStallId === stall.id;
            const noPower = needsPower && stall.powerAvailable === false;
            const blocked = stall.eligible === false || fssaiMissing || productsBlocked || noPower;
            const total = stall.total ?? stall.fee;
            return (
              <div key={stall.id} className="flex flex-col justify-between rounded-2xl border border-charcoal-200 bg-white p-5 shadow-sm">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-red/10 text-brand-red">
                        <LuStore className="h-4 w-4" aria-hidden />
                      </span>
                      <div>
                        <p className="text-lg font-extrabold text-charcoal-900">Stall {stall.stallNumber}</p>
                        <p className="text-xs font-medium text-charcoal-500">{stall.stallSize}</p>
                      </div>
                    </div>
                    {stall.eligible === false ? (
                      <Badge tone="neutral">Other category</Badge>
                    ) : stall.heldByMe ? (
                      <Badge tone="warning">{stall.holdKind && stall.holdKind !== "CHECKOUT" ? STALL_HOLD_LABEL[stall.holdKind] : "Held for you"}</Badge>
                    ) : (
                      <Badge tone="success">Available</Badge>
                    )}
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs text-charcoal-600">
                    <p className="flex items-center gap-1.5 font-medium text-charcoal-800">
                      <LuMapPin className="h-3.5 w-3.5 text-charcoal-400" aria-hidden />
                      {stall.expoZone}
                    </p>
                    <p>{stall.allowedCategory ? `Reserved for: ${vendorCategoryLabel(stall.allowedCategory)}` : "Open to all vendor categories"}</p>
                    {stall.matchesRequestedSize ? <p className="font-medium text-emerald-700">Matches your requested size</p> : null}
                    {stall.moveInSlot ? <p>Move-in: {stall.moveInSlot}</p> : null}
                    <p className={noPower ? "font-medium text-red-700" : undefined}>
                      {stall.powerAvailable === false
                        ? "No power point at this stall"
                        : stall.powerFee
                          ? `Power point: ₹${stall.powerFee.toLocaleString("en-IN")}${needsPower ? " (added for you)" : " if you need it"}`
                          : "Power point included"}
                    </p>
                    {stall.notes ? <p className="text-charcoal-500">{stall.notes}</p> : null}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-charcoal-100 pt-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-500">{total !== stall.fee ? "Stall + power (incl. GST)" : "Stall fee (incl. GST)"}</p>
                    <p className="text-lg font-extrabold text-charcoal-900">₹{total.toLocaleString("en-IN")}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={LuCreditCard}
                    disabled={activeStallId !== null || blocked}
                    title={
                      stall.eligible === false
                        ? "This stall is reserved for another category"
                        : productsBlocked
                          ? "Your product list must be approved first"
                          : noPower
                            ? "This stall has no power point"
                            : undefined
                    }
                    onClick={() => acquire(stall)}
                  >
                    {isPaying ? "Opening..." : "Pay & Book"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
