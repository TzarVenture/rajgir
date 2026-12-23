"use client";

import { useMemo, useState } from "react";
import { LuCreditCard, LuDownload, LuSearch } from "react-icons/lu";
import { Badge, Button, EmptyState, TextInput } from "@/components/ui";
import type { ApiTourismPartnerBooking } from "@/lib/api";
import { bookingDates, formatInr, formatInstant, kindLabel, matchesText, toCsv } from "@/lib/tourismPackages";

type PaymentFilter = "ALL" | "PENDING" | "PAID" | "REFUND_DUE" | "REFUNDED" | "CANCELLED";

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PAYMENT_BADGE: Record<Exclude<PaymentFilter, "ALL">, { label: string; tone: "success" | "warning" | "error" | "neutral" }> = {
  PENDING: { label: "Pending payment", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  REFUND_DUE: { label: "Refund due", tone: "error" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  CANCELLED: { label: "Cancelled / Unpaid", tone: "neutral" },
};

function paymentState(b: ApiTourismPartnerBooking): Exclude<PaymentFilter, "ALL"> {
  if (b.refundStatus === "REFUNDED" || b.payment?.status === "REFUNDED") return "REFUNDED";
  if (b.refundStatus === "DUE" || b.payment?.status === "REFUND_DUE") return "REFUND_DUE";
  if (b.payment?.status === "PAID" || b.paidAt || b.status === "CONFIRMED" || b.status === "CHECKED_IN" || b.status === "NO_SHOW") return "PAID";
  if (b.status === "AWAITING_PAYMENT") return "PENDING";
  return "CANCELLED";
}

/** Pure payment ledger for tourism partners (analytics live on Overview). */
export function PartnerPayments({ bookings }: { bookings: ApiTourismPartnerBooking[] }) {
  const [filter, setFilter] = useState<PaymentFilter>("ALL");
  const [query, setQuery] = useState("");

  // Show every record that has a payment, is awaiting payment, or was cancelled/declined/expired without payment.
  const relevant = useMemo(
    () => bookings.filter((b) => b.status !== "REQUESTED" || b.payment || b.paidAt || b.refundStatus),
    [bookings],
  );

  const counts = useMemo(
    () => ({
      ALL: relevant.length,
      PENDING: relevant.filter((b) => paymentState(b) === "PENDING").length,
      PAID: relevant.filter((b) => paymentState(b) === "PAID").length,
      REFUND_DUE: relevant.filter((b) => paymentState(b) === "REFUND_DUE").length,
      REFUNDED: relevant.filter((b) => paymentState(b) === "REFUNDED").length,
      CANCELLED: relevant.filter((b) => paymentState(b) === "CANCELLED").length,
    }),
    [relevant],
  );

  const paymentRows = useMemo(() => {
    return relevant.filter((b) => {
      const st = paymentState(b);
      if (filter !== "ALL" && st !== filter) return false;
      return matchesText(query, b.reference, b.packageTitle, b.guestName, b.guestEmail, b.guestPhone, b.payment?.paymentId, b.payment?.receipt, b.payment?.method);
    });
  }, [relevant, filter, query]);

  const handleExport = () => {
    downloadCsv(
      `tourism-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        ["Reference", "Package", "Kind", "Guest", "Dates", "Units", "Unit Price INR", "Discount %", "Booking Total INR", "Paid Amount INR", "Payment State", "Method", "Payment ID", "Paid At", "Refund Ref", "Refunded At"],
        paymentRows.map((b) => [
          b.reference,
          b.packageTitle,
          b.kind,
          b.guestName,
          bookingDates(b),
          b.units,
          b.unitPriceInr,
          b.discountPct,
          b.totalInr,
          b.payment?.amountInr ?? "",
          paymentState(b),
          b.payment?.method ?? "",
          b.payment?.paymentId ?? "",
          b.payment?.paidAt ?? b.paidAt ?? "",
          b.payment?.refundReference ?? "",
          b.payment?.refundedAt ?? "",
        ]),
      ),
    );
  };

  return (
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
            ] as [PaymentFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                filter === key ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-full sm:w-64">
            <span className="sr-only">Search payments</span>
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
            <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ref, guest, payment ID…" className="pl-9" />
          </label>
          <Button size="sm" variant="secondary" icon={LuDownload} onClick={handleExport} disabled={paymentRows.length === 0}>
            Export CSV
          </Button>
        </div>
      </div>

      {paymentRows.length === 0 ? (
        <EmptyState
          icon={LuCreditCard}
          title="No payment records match"
          description="Pending payments, completed payments, refunds and cancelled unpaid bookings appear here."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-200 text-xs font-semibold uppercase tracking-wide text-charcoal-500">
                <th className="py-2.5 pr-4">Booking</th>
                <th className="py-2.5 pr-4">Guest</th>
                <th className="py-2.5 pr-4">Amount</th>
                <th className="py-2.5 pr-4">Payment status</th>
                <th className="py-2.5 pr-4">Payment ID / Method</th>
                <th className="py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {paymentRows.map((b) => {
                const st = paymentState(b);
                const badge = PAYMENT_BADGE[st];
                return (
                  <tr key={b.id} className="align-top">
                    <td className="py-3 pr-4">
                      <p className="font-mono text-xs text-charcoal-500">{b.reference}</p>
                      <p className="font-semibold text-charcoal-900">{b.packageTitle}</p>
                      <p className="text-xs text-charcoal-500">
                        {kindLabel(b.kind)} · {bookingDates(b)}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-charcoal-900">{b.guestName}</p>
                      <p className="text-xs text-charcoal-500">{b.guestEmail ?? b.guestPhone ?? "Shared after acceptance"}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-semibold tabular-nums text-charcoal-900">{formatInr(b.payment?.amountInr ?? b.totalInr)}</p>
                      <p className="text-xs text-charcoal-500">
                        {b.units} × {formatInr(b.unitPriceInr)}
                        {b.discountPct ? ` · ${b.discountPct}% off` : ""}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {b.payment?.refundReference ? <p className="mt-1 font-mono text-[11px] text-charcoal-500">Ref: {b.payment.refundReference}</p> : null}
                      {st === "PENDING" && b.payBy ? <p className="mt-1 text-xs text-charcoal-500">Due by {formatInstant(b.payBy)}</p> : null}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-mono text-xs text-charcoal-700">{b.payment?.paymentId ?? "—"}</p>
                      <p className="text-xs uppercase text-charcoal-500">{b.payment?.method ?? (st === "PENDING" ? "Pending checkout" : "—")}</p>
                    </td>
                    <td className="py-3 text-xs text-charcoal-600">
                      {b.payment?.paidAt || b.paidAt ? <p>Paid {formatInstant(b.payment?.paidAt ?? b.paidAt!)}</p> : <p>Created {formatInstant(b.createdAt)}</p>}
                      {b.payment?.refundedAt ? <p className="mt-0.5 text-charcoal-500">Refunded {formatInstant(b.payment.refundedAt)}</p> : null}
                      {b.cancelledAt ? <p className="mt-0.5 text-charcoal-500">Cancelled {formatInstant(b.cancelledAt)}</p> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
