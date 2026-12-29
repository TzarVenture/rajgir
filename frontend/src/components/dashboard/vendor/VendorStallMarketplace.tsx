"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuClock, LuCreditCard, LuFlag, LuHand, LuMapPin, LuStore, LuTrash2, LuUndo2 } from "react-icons/lu";
import { confirmVendorStallPayment, startVendorStallPayment } from "@/app/actions/payments";
import {
  cancelConfirmedStallAction,
  createVendorAppealAction,
  expressStallInterestAction,
  withdrawStallInterestAction,
} from "@/app/actions/vendorOps";
import type { ApiExpoStall, ApiVendorStallsResponse } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import {
  DEFAULT_MAX_STALL_LIMIT,
  STALL_INTEREST_STATUS_LABEL,
  STALL_INTEREST_STATUS_TONE,
  formatCountdown,
  priceRangeLabel,
  productKindLabel,
  vendorCategoryLabel,
} from "@/lib/vendors";
import { Badge, Button, Checkbox, ChoiceChip, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";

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

type Filter = "all" | "mine";

export function VendorStallMarketplace({ data }: { data: ApiVendorStallsResponse }) {
  const router = useRouter();
  const [activeStallId, setActiveStallId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "info"; title: string; text: string } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const busy = useRef(false);

  // Interest modal state
  const [interestStall, setInterestStall] = useState<ApiExpoStall | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [interestNote, setInterestNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Withdraw / Cancel / Appeal modals
  const [withdrawTarget, setWithdrawTarget] = useState<{ interestId: string; stallNumber: string } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ApiExpoStall | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealLimit, setAppealLimit] = useState("4");
  const [appealReason, setAppealReason] = useState("");

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { vendorStatus, availableStalls, vendor, products = [] } = data;
  const maxStallLimit = vendor?.maxStallLimit ?? DEFAULT_MAX_STALL_LIMIT;
  const usedSlots = vendor?.usedSlots ?? 0;
  const atLimit = usedSlots >= maxStallLimit;
  const needsPower = Boolean(vendor?.electricPowerRequired);

  const mineCount = useMemo(() => availableStalls.filter((s) => s.ownedByMe || Boolean(s.myInterest)).length, [availableStalls]);
  const shown = useMemo(
    () =>
      availableStalls.filter((s) => {
        if (filter === "mine") return s.ownedByMe || Boolean(s.myInterest);
        return true;
      }),
    [availableStalls, filter],
  );

  const reset = () => {
    busy.current = false;
    setActiveStallId(null);
  };

  const payForStall = useCallback(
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
          router.refresh();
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
                  setError(`${confirmed.error} If money was deducted, check Payments & Receipts.`);
                  return;
                }
                if (confirmed.status === "CONFIRMED") {
                  setNotice({ tone: "success", title: "Stall booked", text: `Stall ${confirmed.stallNumber} (${confirmed.expoZone}) is now confirmed for your business.` });
                } else {
                  setNotice({
                    tone: "warning",
                    title: "Payment received — refund on its way",
                    text: `${confirmed.message ?? "This stall could not be confirmed."} Track it under Payments & Receipts.`,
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

  const openInterestModal = (stall: ApiExpoStall) => {
    setError(null);
    setNotice(null);
    setInterestStall(stall);
    setSelectedProducts([]);
    setInterestNote("");
  };

  const toggleProduct = (pid: string) => {
    setSelectedProducts((prev) => (prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]));
  };

  const submitInterest = async () => {
    if (!interestStall || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await expressStallInterestAction(interestStall.id, selectedProducts, interestNote);
    setSubmitting(false);
    if (!res.success) {
      setError(res.error ?? "Could not submit your interest.");
      return;
    }
    setNotice({
      tone: "success",
      title: `Interest sent for Stall ${interestStall.stallNumber}`,
      text: "The organisers will review your selected products. If approved, you will have 12 hours to complete payment.",
    });
    setInterestStall(null);
    router.refresh();
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await withdrawStallInterestAction(withdrawTarget.interestId);
    setSubmitting(false);
    if (!res.success) {
      setError(res.error ?? "Could not withdraw interest.");
      return;
    }
    setNotice({ tone: "info", title: "Interest withdrawn", text: `Your interest in Stall ${withdrawTarget.stallNumber} was withdrawn.` });
    setWithdrawTarget(null);
    router.refresh();
  };

  const confirmCancelStall = async () => {
    if (!cancelTarget || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await cancelConfirmedStallAction(cancelTarget.id, cancelReason);
    setSubmitting(false);
    if (!res.success) {
      setError(res.error ?? "Could not cancel stall.");
      return;
    }
    setNotice({ tone: "info", title: "Stall cancelled", text: `Stall ${cancelTarget.stallNumber} was cancelled (no refund).` });
    setCancelTarget(null);
    setCancelReason("");
    router.refresh();
  };

  const submitAppeal = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await createVendorAppealAction(Number(appealLimit), appealReason);
    setSubmitting(false);
    if (!res.success) {
      setError(res.error ?? "Could not submit appeal.");
      return;
    }
    setNotice({ tone: "success", title: "Appeal submitted", text: "The organisers will review your request for extra stalls." });
    setAppealOpen(false);
    setAppealReason("");
    router.refresh();
  };

  if (vendorStatus === "pending") {
    return (
      <Notice tone="info" title="Application pending approval">
        Once the organisers approve your vendor profile, you can express interest in released stalls and select products from your catalog.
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-charcoal-200 bg-surface-soft px-4 py-3 text-sm">
        <div>
          <span className="font-semibold text-charcoal-900">
            Stall slots used: {usedSlots} of {maxStallLimit}
          </span>
          <span className="ml-2 text-xs text-charcoal-600">(active interests + confirmed stalls)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {products.length === 0 ? (
            <Link href="/dashboard/vendor/products" className="text-xs font-semibold text-brand-red underline">
              Add products first →
            </Link>
          ) : null}
          <Button type="button" size="sm" variant="secondary" onClick={() => setAppealOpen(true)}>
            Request more stalls
          </Button>
        </div>
      </div>

      {error ? (
        <Notice tone="error" title="Action could not be completed">
          {error}
        </Notice>
      ) : null}
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter stalls">
        <ChoiceChip selected={filter === "all"} onClick={() => setFilter("all")}>
          All ({availableStalls.length})
        </ChoiceChip>
        <ChoiceChip selected={filter === "mine"} onClick={() => setFilter("mine")}>
          My interests &amp; stalls ({mineCount})
        </ChoiceChip>
      </div>

      {shown.length === 0 ? (
        <Notice tone="info" title={availableStalls.length ? "No stalls match this filter" : "No stalls released yet"}>
          {availableStalls.length ? "Try another filter." : "The organisers have not released stalls yet. You will be notified when stalls open."}
        </Notice>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((stall) => {
            const myInterest = stall.myInterest;
            const isApproved = myInterest?.status === "APPROVED";
            const isPending = myInterest?.status === "PENDING";
            const isConfirmed = stall.ownedByMe || myInterest?.status === "CONFIRMED";
            const isSoldToOther = myInterest?.status === "SOLD_TO_OTHER" || (stall.status === "ALLOCATED" && !stall.ownedByMe);
            const countdown = isApproved ? formatCountdown(myInterest.paymentExpiresAt, nowMs) : "";
            const isExpired = isApproved && countdown === "Expired";
            const noPower = needsPower && stall.powerAvailable === false;
            const total = stall.total ?? stall.fee;
            const gst = stall.gstAmount ?? 0;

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
                    {isConfirmed ? (
                      <Badge tone="success">Confirmed</Badge>
                    ) : myInterest ? (
                      <Badge tone={STALL_INTEREST_STATUS_TONE[myInterest.status] ?? "neutral"}>
                        {isApproved ? "Approved — Pay" : STALL_INTEREST_STATUS_LABEL[myInterest.status] ?? myInterest.status}
                      </Badge>
                    ) : isSoldToOther ? (
                      <Badge tone="neutral">Sold</Badge>
                    ) : stall.eligible === false ? (
                      <Badge tone="neutral">Other category</Badge>
                    ) : (
                      <Badge tone="success">Available</Badge>
                    )}
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs text-charcoal-600">
                    <p className="flex items-center gap-1.5 font-medium text-charcoal-800">
                      <LuMapPin className="h-3.5 w-3.5 text-charcoal-400" aria-hidden />
                      {stall.expoZone}
                    </p>
                    {stall.raceCategory ? (
                      <p className="flex items-center gap-1.5 font-medium text-charcoal-800">
                        <LuFlag className="h-3.5 w-3.5 text-brand-red" aria-hidden />
                        {stall.raceCategory.title} ({stall.raceCategory.distance})
                      </p>
                    ) : null}
                    <p>{stall.allowedCategory ? `Reserved for: ${vendorCategoryLabel(stall.allowedCategory)}` : "Open to all vendor categories"}</p>
                    {stall.moveInSlot ? <p>Move-in: {stall.moveInSlot}</p> : null}
                    <p className={noPower ? "font-medium text-red-700" : undefined}>
                      {stall.powerAvailable === false
                        ? "No power point at this stall"
                        : stall.powerFee
                          ? `Power point: ₹${stall.powerFee.toLocaleString("en-IN")}${needsPower ? " (included below)" : " if needed"}`
                          : "Power point included"}
                    </p>
                    {stall.gstNote ? <p className="text-charcoal-500">{stall.gstNote}</p> : null}
                    {stall.mapsLink || (stall.latitude != null && stall.longitude != null) ? (
                      <a
                        href={
                          stall.latitude != null && stall.longitude != null
                            ? `https://www.google.com/maps/search/?api=1&query=${stall.latitude},${stall.longitude}`
                            : stall.mapsLink!
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-brand-red hover:underline"
                      >
                        <LuMapPin className="h-3.5 w-3.5" aria-hidden />
                        Open in Google Maps
                      </a>
                    ) : null}
                    {stall.notes ? <p className="text-charcoal-500">{stall.notes}</p> : null}
                  </div>

                  {isApproved && myInterest.paymentExpiresAt ? (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <LuClock className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                      {isExpired ? (
                        <span className="font-semibold">Payment window expired</span>
                      ) : (
                        <>
                          Pay within <span className="font-bold tabular-nums">{countdown}</span> or this stall reopens.
                        </>
                      )}
                    </div>
                  ) : null}
                  {myInterest?.status === "SOLD_TO_OTHER" ? (
                    <p className="mt-3 rounded-lg bg-charcoal-50 px-3 py-2 text-xs text-charcoal-700">
                      This stall has been sold to another vendor. Apply for another available stall.
                    </p>
                  ) : null}
                  {myInterest?.adminNote ? (
                    <p className="mt-2 text-xs text-charcoal-700">
                      <span className="font-semibold">Organisers:</span> {myInterest.adminNote}
                    </p>
                  ) : null}
                </div>

                <div className="mt-5 space-y-2 border-t border-charcoal-100 pt-4">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-500">
                        {total !== stall.fee ? "Stall + power" : "Stall fee"} (incl. GST)
                      </p>
                      <p className="text-lg font-extrabold text-charcoal-900">₹{total.toLocaleString("en-IN")}</p>
                      {gst > 0 ? <p className="text-[11px] text-charcoal-500">Includes ₹{gst.toLocaleString("en-IN")} GST</p> : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {isConfirmed ? (
                      <>
                        <Link href="/dashboard/vendor/stall" className="text-xs font-semibold text-brand-red underline">
                          Move-in details
                        </Link>
                        <Button type="button" size="sm" variant="tertiary" icon={LuTrash2} onClick={() => setCancelTarget(stall)}>
                          Cancel (no refund)
                        </Button>
                      </>
                    ) : isApproved && !isExpired ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          icon={LuCreditCard}
                          disabled={activeStallId !== null}
                          onClick={() => payForStall(stall)}
                        >
                          {activeStallId === stall.id ? "Opening..." : "Pay & Book"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={LuUndo2}
                          onClick={() => setWithdrawTarget({ interestId: myInterest.id, stallNumber: stall.stallNumber })}
                        >
                          Withdraw
                        </Button>
                      </>
                    ) : isPending ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuUndo2}
                        onClick={() => setWithdrawTarget({ interestId: myInterest.id, stallNumber: stall.stallNumber })}
                      >
                        Withdraw interest
                      </Button>
                    ) : !isSoldToOther ? (
                      <div className="space-y-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          icon={LuHand}
                          disabled={stall.eligible === false || noPower || atLimit || products.length === 0}
                          onClick={() => openInterestModal(stall)}
                        >
                          I&apos;m interested
                        </Button>
                        {products.length === 0 ? (
                          <p className="text-[11px] text-amber-800">Add at least one product in My products first.</p>
                        ) : noPower ? (
                          <p className="text-[11px] text-red-700">Your profile asks for electricity, and this stall has no power point.</p>
                        ) : atLimit ? (
                          <p className="text-[11px] text-amber-800">Stall limit reached ({usedSlots}/{maxStallLimit}). Click &quot;Request more stalls&quot; above.</p>
                        ) : stall.eligible === false ? (
                          <p className="text-[11px] text-charcoal-600">Reserved for another vendor category.</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Express Interest Modal */}
      <Modal
        open={interestStall !== null}
        onClose={() => setInterestStall(null)}
        title={interestStall ? `Express interest — Stall ${interestStall.stallNumber}` : "Express interest"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setInterestStall(null)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={submitInterest} loading={submitting} disabled={submitting || selectedProducts.length === 0}>
              Send interest
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-600">
            Select the products from your catalog you plan to sell at <strong>Stall {interestStall?.stallNumber}</strong>. Selected products will be locked from editing or deleting while this request or booking is active.
          </p>
          {products.length === 0 ? (
            <Notice tone="warning" title="No products in your catalog">
              Add your products first under{" "}
              <Link href="/dashboard/vendor/products" className="font-semibold underline">
                My products
              </Link>
              .
            </Notice>
          ) : (
            <ul className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-charcoal-200 p-3">
              {products.map((p) => (
                <li key={p.id}>
                  <Checkbox checked={selectedProducts.includes(p.id)} onChange={() => toggleProduct(p.id)}>
                    <span className="font-medium text-charcoal-900">{p.name}</span>
                    <span className="ml-2 text-xs text-charcoal-500">
                      {productKindLabel(p.kind)}
                      {priceRangeLabel(p.priceMin, p.priceMax) ? ` · ${priceRangeLabel(p.priceMin, p.priceMax)}` : ""}
                    </span>
                  </Checkbox>
                </li>
              ))}
            </ul>
          )}
          <Field label="Note to organisers (optional)" htmlFor="interest-note">
            <Textarea id="interest-note" rows={2} maxLength={400} value={interestNote} onChange={(e) => setInterestNote(e.target.value)} placeholder="Any setup note or preference..." />
          </Field>
        </div>
      </Modal>

      {/* Withdraw Interest Modal */}
      <Modal
        open={withdrawTarget !== null}
        onClose={() => setWithdrawTarget(null)}
        title="Withdraw stall interest?"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWithdrawTarget(null)}>
              Keep it
            </Button>
            <Button type="button" variant="primary" onClick={confirmWithdraw} loading={submitting} disabled={submitting}>
              Withdraw interest
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          Withdraw your interest request for <strong>Stall {withdrawTarget?.stallNumber}</strong>? This frees up one of your stall slots immediately.
        </p>
      </Modal>

      {/* Cancel Confirmed Stall Modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Stall ${cancelTarget?.stallNumber ?? ""}?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>
              Keep stall
            </Button>
            <Button type="button" variant="primary" onClick={confirmCancelStall} loading={submitting} disabled={submitting}>
              Confirm cancellation (no refund)
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Notice tone="warning" title="No refund policy">
            Cancelling a confirmed stall releases it back to the marketplace immediately. <strong>There is no refund</strong> for cancelled stalls.
          </Notice>
          <Field label="Reason (optional)" htmlFor="cancel-reason">
            <Textarea id="cancel-reason" rows={2} maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          </Field>
        </div>
      </Modal>

      {/* Appeal for Extra Stalls Modal */}
      <Modal
        open={appealOpen}
        onClose={() => setAppealOpen(false)}
        title="Request more than 2 stalls"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAppealOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={submitAppeal} loading={submitting} disabled={submitting || appealReason.trim().length < 10}>
              Submit appeal
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-600">
            By default each vendor can hold/apply for up to {maxStallLimit} stalls. Explain why you need additional stalls for the organisers to review.
          </p>
          <Field label="Total stalls requested" htmlFor="appeal-limit" required>
            <TextInput id="appeal-limit" inputMode="numeric" value={appealLimit} onChange={(e) => setAppealLimit(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Reason" htmlFor="appeal-reason" required hint="Minimum 10 characters.">
            <Textarea id="appeal-reason" rows={3} maxLength={500} value={appealReason} onChange={(e) => setAppealReason(e.target.value)} placeholder="e.g. We need separate counters for beverages and packaged nutrition." />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
