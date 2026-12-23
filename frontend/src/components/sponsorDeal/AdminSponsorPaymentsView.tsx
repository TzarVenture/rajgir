"use client";

import { useMemo, useState } from "react";
import { LuSearch } from "react-icons/lu";
import { StatCard, TextInput } from "@/components/ui";
import type { ApiAdminSponsorPayment } from "@/lib/api";
import { inr } from "./labels";
import { PaymentRequests } from "./PaymentRequests";

type Filter = "ALL" | "OPEN" | "OVERDUE" | "PAID" | "CANCELLED" | "REFUND";

/** Every payment request of every sponsor, with totals, filters and the refunds that are due. */
export function AdminSponsorPaymentsView({ payments }: { payments: ApiAdminSponsorPayment[] }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [q, setQ] = useState("");
  const test: Record<Filter, (p: ApiAdminSponsorPayment) => boolean> = {
    ALL: () => true,
    OPEN: (p) => p.status === "REQUESTED",
    OVERDUE: (p) => p.overdue,
    PAID: (p) => p.status === "PAID",
    CANCELLED: (p) => p.status === "CANCELLED",
    REFUND: (p) => p.refundDue.length > 0,
  };
  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return payments.filter(test[filter]).filter((p) => !text || [p.reference, p.title, p.sponsor.brandName, p.providerPaymentId ?? ""].some((v) => v.toLowerCase().includes(text)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments, filter, q]);
  const sum = (f: (p: ApiAdminSponsorPayment) => boolean) => payments.filter(f).reduce((s, p) => s + p.amountInr, 0);
  const LABELS: Array<[Filter, string]> = [
    ["ALL", "All"],
    ["OPEN", "To pay"],
    ["OVERDUE", "Overdue"],
    ["PAID", "Paid"],
    ["CANCELLED", "Cancelled"],
    ["REFUND", "Refund due"],
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Collected" value={inr(sum(test.PAID))} hint={`${payments.filter(test.PAID).length} paid`} />
        <StatCard label="Waiting to be paid" value={inr(sum(test.OPEN))} hint={`${payments.filter(test.OPEN).length} open`} />
        <StatCard label="Overdue" value={inr(sum(test.OVERDUE))} hint={`${payments.filter(test.OVERDUE).length} overdue`} />
        <StatCard label="Refunds due" value={String(payments.reduce((n, p) => n + p.refundDue.length, 0))} hint="Refund them in Razorpay" />
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Filter payments" className="flex flex-wrap gap-2">
          {LABELS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3 py-1 text-sm ${filter === key ? "border-brand-red bg-brand-red-light text-brand-red-dark" : "border-charcoal-200 bg-white text-charcoal-700"}`}
            >
              {label} ({payments.filter(test[key]).length})
            </button>
          ))}
        </nav>
        <div className="relative max-w-xs">
          <LuSearch aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400" />
          <label htmlFor="sp-search" className="sr-only">
            Search payments
          </label>
          <TextInput id="sp-search" className="pl-9" placeholder="Reference, brand or payment ID" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <PaymentRequests payments={shown} viewer="staff" showSponsor />
    </div>
  );
}
