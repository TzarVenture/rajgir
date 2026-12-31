"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LuCreditCard, LuExternalLink, LuSearch } from "react-icons/lu";
import { Badge, ChoiceChip, EmptyState, TextInput } from "@/components/ui";
import { PortalMyPayments } from "@/components/tourism/PortalMyPayments";
import type { ApiGroupPaymentOrder, ApiSponsorPaymentsPage, ApiTourismGuestBooking, ApiVendorStallReceipt } from "@/lib/api";

type TypeFilter = "ALL" | "TOURISM" | "GROUP_RACES" | "VENDOR_STALL" | "SPONSORSHIP";
type StatusFilter = "ALL" | "PENDING" | "PAID" | "REFUND_DUE" | "REFUNDED" | "CANCELLED";

interface UnifiedPaymentRow {
  id: string;
  source: Exclude<TypeFilter, "ALL">;
  sourceLabel: string;
  title: string;
  subtitle: string;
  amount: number;
  status: Exclude<StatusFilter, "ALL">;
  statusLabel: string;
  statusTone: "success" | "warning" | "error" | "neutral";
  dateIso: string;
  href: string;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" });

const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function normalizeGroupOrders(orders: ApiGroupPaymentOrder[], href: string): UnifiedPaymentRow[] {
  return orders.map((o) => {
    const status: Exclude<StatusFilter, "ALL"> =
      o.status === "PAID"
        ? "PAID"
        : o.status === "REFUND_DUE"
          ? "REFUND_DUE"
          : o.status === "FAILED"
            ? "CANCELLED"
            : "PENDING";
    return {
      id: `group-${o.id}`,
      source: "GROUP_RACES",
      sourceLabel: "Group Races",
      title: `Bulk race payment (${o.runnerCount} runner${o.runnerCount === 1 ? "" : "s"})`,
      subtitle: `${o.receipt}${o.failureReason ? ` · ${o.failureReason}` : ""}`,
      amount: o.amountInr,
      status,
      statusLabel:
        o.status === "PAID"
          ? "Paid"
          : o.status === "REFUND_DUE"
            ? "Refund due"
            : o.status === "FAILED"
              ? "Failed"
              : "Pending",
      statusTone:
        o.status === "PAID"
          ? "success"
          : o.status === "REFUND_DUE" || o.status === "FAILED"
            ? "error"
            : "warning",
      dateIso: o.paidAt ?? o.createdAt,
      href,
    };
  });
}

function normalizeVendorOrders(orders: ApiVendorStallReceipt[]): UnifiedPaymentRow[] {
  return orders.map((o) => {
    const status: Exclude<StatusFilter, "ALL"> =
      o.status === "REFUNDED"
        ? "REFUNDED"
        : o.status === "REFUND_DUE"
          ? "REFUND_DUE"
          : o.status === "PAID"
            ? "PAID"
            : "CANCELLED";
    return {
      id: `vendor-${o.id}`,
      source: "VENDOR_STALL",
      sourceLabel: "Expo Stall",
      title: `Stall ${o.stallNumber ?? "—"}`,
      subtitle: `${o.receipt}${o.expoZone ? ` · ${o.expoZone}` : ""}`,
      amount: o.amount,
      status,
      statusLabel:
        status === "PAID" ? "Paid" : status === "REFUND_DUE" ? "Refund due" : status === "REFUNDED" ? "Refunded" : "Unpaid",
      statusTone: status === "PAID" ? "success" : status === "REFUND_DUE" ? "error" : "neutral",
      dateIso: o.paidAt ?? o.createdAt,
      href: "/dashboard/vendor/payments",
    };
  });
}

function normalizeSponsorPayments(page: ApiSponsorPaymentsPage | null): UnifiedPaymentRow[] {
  if (!page?.payments) return [];
  return page.payments.map((p) => {
    const status: Exclude<StatusFilter, "ALL"> =
      p.status === "PAID" ? "PAID" : p.status === "REQUESTED" ? "PENDING" : "CANCELLED";
    return {
      id: `sponsor-${p.id}`,
      source: "SPONSORSHIP",
      sourceLabel: "Sponsorship",
      title: p.title,
      subtitle: p.reference || (p.dueDate ? `Due ${fmtDate(p.dueDate)}` : "Sponsorship payment"),
      amount: p.amountInr,
      status,
      statusLabel: status === "PAID" ? "Paid" : status === "PENDING" ? "Pending payment" : "Cancelled",
      statusTone: status === "PAID" ? "success" : status === "PENDING" ? "warning" : "neutral",
      dateIso: p.paidAt ?? p.createdAt,
      href: "/dashboard/sponsor/payments",
    };
  });
}

export function AllPortalPayments({
  tourismBookings,
  vendorOrders = [],
  sponsorPayments = null,
  groupOrders = [],
  groupHref = "/dashboard/team/races",
}: {
  tourismBookings: ApiTourismGuestBooking[];
  vendorOrders?: ApiVendorStallReceipt[];
  sponsorPayments?: ApiSponsorPaymentsPage | null;
  groupOrders?: ApiGroupPaymentOrder[];
  groupHref?: string;
}) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [query, setQuery] = useState("");

  const extraRows = useMemo(
    () => [
      ...normalizeGroupOrders(groupOrders, groupHref),
      ...normalizeVendorOrders(vendorOrders),
      ...normalizeSponsorPayments(sponsorPayments),
    ],
    [groupOrders, groupHref, vendorOrders, sponsorPayments],
  );

  // If the user has only tourism bookings (e.g., standard runner), reuse PortalMyPayments cleanly with type chip.
  const hasGroup = groupOrders.length > 0;
  const hasVendor = vendorOrders.length > 0;
  const hasSponsor = (sponsorPayments?.payments?.length ?? 0) > 0;
  const showTypeTabs = hasGroup || hasVendor || hasSponsor;

  const filteredExtra = useMemo(() => {
    const q = query.trim().toLowerCase();
    return extraRows
      .filter((r) => (typeFilter === "ALL" ? true : r.source === typeFilter))
      .filter((r) => (statusFilter === "ALL" ? true : r.status === statusFilter))
      .filter((r) => (!q ? true : `${r.title} ${r.subtitle} ${r.sourceLabel}`.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());
  }, [extraRows, typeFilter, statusFilter, query]);

  if (!showTypeTabs) {
    return <PortalMyPayments bookings={tourismBookings} />;
  }

  return (
    <div className="space-y-6">
      {/* Type filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by payment type">
          <ChoiceChip selected={typeFilter === "ALL"} onClick={() => setTypeFilter("ALL")}>
            All payments
          </ChoiceChip>
          {tourismBookings.length > 0 ? (
            <ChoiceChip selected={typeFilter === "TOURISM"} onClick={() => setTypeFilter("TOURISM")}>
              Tourism ({tourismBookings.length})
            </ChoiceChip>
          ) : null}
          {hasGroup ? (
            <ChoiceChip selected={typeFilter === "GROUP_RACES"} onClick={() => setTypeFilter("GROUP_RACES")}>
              Group Races ({groupOrders.length})
            </ChoiceChip>
          ) : null}
          {hasVendor ? (
            <ChoiceChip selected={typeFilter === "VENDOR_STALL"} onClick={() => setTypeFilter("VENDOR_STALL")}>
              Expo Stalls ({vendorOrders.length})
            </ChoiceChip>
          ) : null}
          {hasSponsor ? (
            <ChoiceChip selected={typeFilter === "SPONSORSHIP"} onClick={() => setTypeFilter("SPONSORSHIP")}>
              Sponsorships ({sponsorPayments?.payments.length ?? 0})
            </ChoiceChip>
          ) : null}
        </div>
      </div>

      {/* Vendor & Sponsorship unified ledger */}
      {typeFilter !== "TOURISM" && filteredExtra.length >= 0 && (typeFilter !== "ALL" || extraRows.length > 0) ? (
        <div className="space-y-3">
          {typeFilter === "ALL" ? <h2 className="text-sm font-bold text-charcoal-900">Group, Stall &amp; Sponsorship Payments</h2> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(["ALL", "PENDING", "PAID", "REFUND_DUE", "REFUNDED", "CANCELLED"] as const).map((s) => (
                <ChoiceChip key={s} selected={statusFilter === s} onClick={() => setStatusFilter(s)}>
                  {s === "ALL"
                    ? "All"
                    : s === "PENDING"
                      ? "Pending"
                      : s === "PAID"
                        ? "Paid"
                        : s === "REFUND_DUE"
                          ? "Refund due"
                          : s === "REFUNDED"
                            ? "Refunded"
                            : "Cancelled"}
                </ChoiceChip>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
              <TextInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search receipt or item..."
                className="pl-9"
              />
            </div>
          </div>

          {filteredExtra.length === 0 ? (
            <EmptyState
              icon={LuCreditCard}
              title="No matching payments"
              description="Try changing your type or status filter."
            />
          ) : (
            <ul className="divide-y divide-charcoal-200 overflow-hidden rounded-2xl border border-charcoal-200 bg-white">
              {filteredExtra.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">{r.sourceLabel}</Badge>
                      <p className="font-semibold text-charcoal-900">{r.title}</p>
                      <Badge tone={r.statusTone}>{r.statusLabel}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-charcoal-500">
                      {r.subtitle} · {fmtDate(r.dateIso)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <p className="text-base font-bold text-charcoal-900 tabular-nums">{fmtInr(r.amount)}</p>
                    <Link
                      href={r.href}
                      className="inline-flex items-center gap-1 rounded-lg border border-charcoal-200 px-2.5 py-1.5 text-xs font-semibold text-charcoal-700 hover:bg-charcoal-50"
                    >
                      View <LuExternalLink className="h-3 w-3" aria-hidden />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* Tourism bookings payments */}
      {(typeFilter === "ALL" || typeFilter === "TOURISM") && tourismBookings.length > 0 ? (
        <div className="space-y-3">
          {typeFilter === "ALL" ? <h2 className="text-sm font-bold text-charcoal-900">Tourism Booking Payments</h2> : null}
          <PortalMyPayments bookings={tourismBookings} />
        </div>
      ) : null}
    </div>
  );
}
