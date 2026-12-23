"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCreditCard, LuSearch } from "react-icons/lu";
import { confirmTourismPaymentAction, startTourismPaymentAction } from "@/app/actions/tourism";
import { Badge, Button, EmptyState, Notice, TextInput } from "@/components/ui";
import type { ApiTourismGuestBooking } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import { loadRazorpayCheckout } from "@/lib/razorpayCheckout";
import { bookingDates, formatInr, formatInstant, kindLabel, matchesText } from "@/lib/tourismPackages";

type PayFilter = "ALL" | "PENDING" | "PAID" | "REFUND_DUE" | "REFUNDED" | "CANCELLED";

const BADGE: Record<Exclude<PayFilter, "ALL">, { label: string; tone: "success" | "warning" | "error" | "neutral" }> = {
  PENDING: { label: "Pending payment", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  REFUND_DUE: { label: "Refund due", tone: "error" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  CANCELLED: { label: "Cancelled / Unpaid", tone: "neutral" },
};

function payState(b: ApiTourismGuestBooking): Exclude<PayFilter, "ALL"> {
  if (b.refundStatus === "REFUNDED" || b.payment?.status === "REFUNDED") return "REFUNDED";
  if (b.refundStatus === "DUE" || b.payment?.status === "REFUND_DUE") return "REFUND_DUE";
  if (b.payment?.status === "PAID" || b.paidAt || b.status === "CONFIRMED" || b.status === "CHECKED_IN" || b.status === "NO_SHOW") return "PAID";
  if (b.status === "AWAITING_PAYMENT") return "PENDING";
  return "CANCELLED";
}

function cancelledByLabel(by: ApiTourismGuestBooking["cancelledBy"]): string | null {
  if (by === "GUEST") return "Cancelled by you";
  if (by === "PARTNER") return "Cancelled by partner";
  if (by === "ADMIN") return "Cancelled by admin";
  if (by === "SYSTEM") return "Expired";
  return null;
}

/** Pure payment ledger for any signed-in user's tourism bookings: pending, paid, refunded, and cancelled. */
export function PortalMyPayments({ bookings }: { bookings: ApiTourismGuestBooking[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<PayFilter>("ALL");
  const [query, setQuery] = useState("");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "error"; title: string; text: string } | null>(null);
  const busy = useRef(false);

  const reset = () => {
    busy.current = false;
    setPayingId(null);
  };

  const pay = async (b: ApiTourismGuestBooking) => {
    if (busy.current) return;
    busy.current = true;
    setNotice(null);
    setPayingId(b.id);
    try {
      const started = await startTourismPaymentAction(b.id);
      if (!started.success || !started.data) {
        setNotice({ tone: "error", title: "Payment could not start", text: started.error ?? "Please try again." });
        reset();
        router.refresh();
        return;
      }
      if (!(await loadRazorpayCheckout()) || !window.Razorpay) {
        setNotice({ tone: "error", title: "Checkout could not open", text: "Check your connection or ad blocker and try again." });
        reset();
        return;
      }
      const order = started.data;
      const rzp = new window.Razorpay(
        buildCheckoutOptions(
          { ...order, registrationNumber: `Booking ${order.reference}` },
          {
            onSuccess: async (response) => {
              const confirmed = await confirmTourismPaymentAction(response);
              reset();
              if (!confirmed.success || !confirmed.data) {
                setNotice({
                  tone: "warning",
                  title: "Payment received, confirmation pending",
                  text: `${confirmed.error ?? "We could not confirm it yet."} If money was deducted, it is confirmed automatically within a few minutes.`,
                });
              } else if (confirmed.data.status === "CONFIRMED") {
                setNotice({ tone: "success", title: "Payment completed", text: `${order.reference} is paid and confirmed.` });
              } else {
                setNotice({ tone: "warning", title: "Payment will be refunded", text: confirmed.data.message ?? "This booking could not be confirmed; you will be refunded in full." });
              }
              router.refresh();
            },
            onDismiss: reset,
          },
        ),
      );
      rzp.on("payment.failed", (evt) => {
        reset();
        setNotice({ tone: "error", title: "Payment failed", text: evt.error?.description ?? "Please try again." });
      });
      rzp.open();
    } catch {
      reset();
      setNotice({ tone: "error", title: "Payment could not start", text: "Please try again." });
    }
  };

  // Every booking with a payment action due, completed payment, refund, or closed/unpaid status.
  const relevant = useMemo(() => bookings.filter((b) => b.status !== "REQUESTED" || b.payment || b.paidAt || b.refundStatus), [bookings]);
  const counts = useMemo(
    () => ({
      ALL: relevant.length,
      PENDING: relevant.filter((b) => payState(b) === "PENDING").length,
      PAID: relevant.filter((b) => payState(b) === "PAID").length,
      REFUND_DUE: relevant.filter((b) => payState(b) === "REFUND_DUE").length,
      REFUNDED: relevant.filter((b) => payState(b) === "REFUNDED").length,
      CANCELLED: relevant.filter((b) => payState(b) === "CANCELLED").length,
    }),
    [relevant],
  );

  const shown = useMemo(
    () =>
      relevant.filter(
        (b) => (filter === "ALL" || payState(b) === filter) && matchesText(query, b.reference, b.packageTitle, b.partnerName, b.payment?.paymentId, b.payment?.method),
      ),
    [relevant, filter, query],
  );

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}

      <div className="space-y-4 rounded-xl border border-charcoal-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Filter payments" className="flex flex-wrap gap-2">
            {(
              [
                ["ALL", `All (${counts.ALL})`],
                ["PENDING", `Pending payment (${counts.PENDING})`],
                ["PAID", `Paid (${counts.PAID})`],
                ["REFUND_DUE", `Refund due (${counts.REFUND_DUE})`],
                ["REFUNDED", `Refunded (${counts.REFUNDED})`],
                ["CANCELLED", `Cancelled / Unpaid (${counts.CANCELLED})`],
              ] as [PayFilter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                  filter === k ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <label className="relative w-full sm:w-64">
            <span className="sr-only">Search payments</span>
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
            <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ref, package, payment ID…" className="pl-9" />
          </label>
        </div>

        {shown.length === 0 ? (
          <EmptyState
            icon={LuCreditCard}
            title="No payment records match"
            description="Accepted bookings waiting for payment, completed payments, refunds and cancelled bookings appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-charcoal-200 text-xs font-semibold uppercase tracking-wide text-charcoal-500">
                  <th className="py-2.5 pr-4">Booking</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5 pr-4">Payment status</th>
                  <th className="py-2.5 pr-4">Payment ID / Method</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {shown.map((b) => {
                  const st = payState(b);
                  const badge = BADGE[st];
                  const by = b.status === "CANCELLED" || b.status === "EXPIRED" ? cancelledByLabel(b.cancelledBy) : null;
                  return (
                    <tr key={b.id} className="align-top">
                      <td className="py-3 pr-4">
                        <p className="font-mono text-xs text-charcoal-500">{b.reference}</p>
                        <p className="font-semibold text-charcoal-900">
                          {b.packageId ? (
                            <Link href={`/tourism/${b.packageId}`} className="hover:text-brand-red hover:underline">
                              {b.packageTitle}
                            </Link>
                          ) : (
                            b.packageTitle
                          )}
                        </p>
                        <p className="text-xs text-charcoal-500">
                          {b.partnerName} · {kindLabel(b.kind)} · {bookingDates(b)}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold tabular-nums text-charcoal-900">{formatInr(b.payment?.amountInr ?? b.totalInr)}</p>
                        {b.discountPct > 0 ? <p className="text-xs text-emerald-700">Incl. {b.discountPct}% runner discount</p> : null}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        {st === "PENDING" && b.payBy ? <p className="mt-1 text-xs text-charcoal-500">Pay by {formatInstant(b.payBy)}</p> : null}
                        {b.payment?.paidAt || b.paidAt ? <p className="mt-1 text-xs text-charcoal-500">Paid {formatInstant(b.payment?.paidAt ?? b.paidAt!)}</p> : null}
                        {b.payment?.refundReference ? <p className="mt-1 font-mono text-[11px] text-charcoal-500">Refund ref: {b.payment.refundReference}</p> : null}
                        {by ? <p className="mt-1 text-xs text-charcoal-500">{by}</p> : null}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-mono text-xs text-charcoal-700">{b.payment?.paymentId ?? "—"}</p>
                        <p className="text-xs uppercase text-charcoal-500">{b.payment?.method ?? (st === "PENDING" ? "Not paid yet" : "—")}</p>
                      </td>
                      <td className="py-3 text-right">
                        {st === "PENDING" ? (
                          <Button size="sm" icon={LuCreditCard} loading={payingId === b.id} onClick={() => pay(b)}>
                            Pay {formatInr(b.totalInr)}
                          </Button>
                        ) : (
                          <Link href="/dashboard/bookings" className="text-xs font-semibold text-charcoal-700 hover:text-brand-red hover:underline">
                            View booking
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
