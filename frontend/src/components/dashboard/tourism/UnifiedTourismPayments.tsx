"use client";

import { useMemo, useState } from "react";
import { LuArrowDownLeft, LuArrowUpRight, LuWallet } from "react-icons/lu";
import { PartnerPayments } from "@/components/dashboard/tourism/PartnerPayments";
import { PortalMyPayments } from "@/components/tourism/PortalMyPayments";
import { Badge, ChoiceChip, EmptyState, StatCard } from "@/components/ui";
import type { ApiTourismGuestBooking, ApiTourismPartnerBooking } from "@/lib/api";

const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

type LedgerTab = "ALL" | "CREDIT" | "DEBIT";

/**
 * Single unified Payments page for Tourism Partners showing both:
 * - Credit (Received): guest bookings paid for this partner's listings.
 * - Debit (Paid): personal bookings this partner made on other partners' listings.
 */
export function UnifiedTourismPayments({
  receivedBookings,
  paidBookings,
}: {
  receivedBookings: ApiTourismPartnerBooking[];
  paidBookings: ApiTourismGuestBooking[];
}) {
  const [tab, setTab] = useState<LedgerTab>("ALL");

  const totals = useMemo(() => {
    const creditPaid = receivedBookings.filter((b) => b.payment?.status === "PAID");
    const debitPaid = paidBookings.filter((b) => b.payment?.status === "PAID");
    const debitPending = paidBookings.filter((b) => b.status === "AWAITING_PAYMENT");
    const credit = creditPaid.reduce((sum, b) => sum + (b.payment?.amountInr ?? b.totalInr), 0);
    const debit = debitPaid.reduce((sum, b) => sum + (b.payment?.amountInr ?? b.totalInr), 0);
    return {
      credit,
      creditCount: creditPaid.length,
      debit,
      debitCount: debitPaid.length,
      debitPendingCount: debitPending.length,
      net: credit - debit,
    };
  }, [receivedBookings, paidBookings]);

  return (
    <div className="space-y-6">
      {/* Credit / Debit / Net Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Received (Credit)"
          value={fmtInr(totals.credit)}
          hint={`${totals.creditCount} paid guest booking${totals.creditCount === 1 ? "" : "s"}`}
          icon={LuArrowDownLeft}
        />
        <StatCard
          label="Paid (Debit)"
          value={fmtInr(totals.debit)}
          hint={
            totals.debitPendingCount > 0
              ? `${totals.debitPendingCount} awaiting payment · ${totals.debitCount} paid`
              : `${totals.debitCount} booking${totals.debitCount === 1 ? "" : "s"} paid`
          }
          icon={LuArrowUpRight}
        />
        <StatCard
          label="Net Balance"
          value={`${totals.net < 0 ? "-" : ""}${fmtInr(Math.abs(totals.net))}`}
          hint="Received minus paid"
          icon={LuWallet}
        />
      </div>

      {/* Filter Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-charcoal-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Payment direction">
          <ChoiceChip selected={tab === "ALL"} onClick={() => setTab("ALL")}>
            All ({receivedBookings.length + paidBookings.length})
          </ChoiceChip>
          <ChoiceChip selected={tab === "CREDIT"} onClick={() => setTab("CREDIT")}>
            Received / Credit ({receivedBookings.length})
          </ChoiceChip>
          <ChoiceChip selected={tab === "DEBIT"} onClick={() => setTab("DEBIT")}>
            Paid / Debit ({paidBookings.length})
          </ChoiceChip>
        </div>
        {totals.debitPendingCount > 0 ? (
          <Badge tone="warning">
            {totals.debitPendingCount} outgoing payment{totals.debitPendingCount === 1 ? "" : "s"} due
          </Badge>
        ) : null}
      </div>

      {/* Received (Credit) Section */}
      {tab === "ALL" || tab === "CREDIT" ? (
        <section className="space-y-4 rounded-card border border-charcoal-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-charcoal-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <LuArrowDownLeft className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h2 className="text-sm font-bold text-charcoal-900">Received (Credit)</h2>
                <p className="text-xs text-charcoal-500">Incoming payments from guests booking your listings</p>
              </div>
            </div>
            <p className="text-sm font-bold tabular-nums text-emerald-700">+{fmtInr(totals.credit)}</p>
          </div>
          <PartnerPayments bookings={receivedBookings} />
        </section>
      ) : null}

      {/* Paid (Debit) Section */}
      {tab === "ALL" || tab === "DEBIT" ? (
        <section className="space-y-4 rounded-card border border-charcoal-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-charcoal-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-red-light/40 text-brand-red">
                <LuArrowUpRight className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h2 className="text-sm font-bold text-charcoal-900">Paid (Debit)</h2>
                <p className="text-xs text-charcoal-500">Your personal bookings and pending payments due</p>
              </div>
            </div>
            <p className="text-sm font-bold tabular-nums text-brand-red">-{fmtInr(totals.debit)}</p>
          </div>
          {paidBookings.length === 0 ? (
            <EmptyState
              icon={LuArrowUpRight}
              title="No outgoing payments yet"
              description="Any tourism packages or stays you book personally will appear here as debit entries."
            />
          ) : (
            <PortalMyPayments bookings={paidBookings} />
          )}
        </section>
      ) : null}
    </div>
  );
}
