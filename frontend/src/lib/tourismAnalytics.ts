import type { ApiTourismAdminBooking, ApiTourismBookingStatus, ApiTourismKind, ApiTourismPartnerBooking } from "@/lib/api";
import { kindLabel } from "@/lib/tourismPackages";

export type AnyTourismBooking = ApiTourismPartnerBooking | ApiTourismAdminBooking;

export interface TourismBookingStats {
  total: number;
  requested: number;
  awaitingPayment: number;
  confirmed: number;
  checkedIn: number;
  noShow: number;
  declined: number;
  cancelled: number;
  expired: number;
  paidCount: number;
  grossCollectedInr: number;
  refundsDueCount: number;
  refundsDueInr: number;
  refundedCount: number;
  refundedInr: number;
  netRevenueInr: number;
  pendingPipelineInr: number;
  avgPaidBookingInr: number;
  conversionRatePct: number;
}

const PAID_STATUSES = new Set<ApiTourismBookingStatus>(["CONFIRMED", "CHECKED_IN", "NO_SHOW"]);

export function isPaidBooking(b: AnyTourismBooking): boolean {
  return b.payment?.status === "PAID" || PAID_STATUSES.has(b.status) || Boolean(b.paidAt);
}

/** Compute real-time booking and payment KPIs from a list of tourism bookings. */
export function computeTourismStats(bookings: AnyTourismBooking[]): TourismBookingStats {
  let requested = 0;
  let awaitingPayment = 0;
  let confirmed = 0;
  let checkedIn = 0;
  let noShow = 0;
  let declined = 0;
  let cancelled = 0;
  let expired = 0;
  let paidCount = 0;
  let grossCollectedInr = 0;
  let refundsDueCount = 0;
  let refundsDueInr = 0;
  let refundedCount = 0;
  let refundedInr = 0;
  let pendingPipelineInr = 0;

  for (const b of bookings) {
    switch (b.status) {
      case "REQUESTED":
        requested += 1;
        pendingPipelineInr += b.totalInr;
        break;
      case "AWAITING_PAYMENT":
        awaitingPayment += 1;
        pendingPipelineInr += b.totalInr;
        break;
      case "CONFIRMED":
        confirmed += 1;
        break;
      case "CHECKED_IN":
        checkedIn += 1;
        break;
      case "NO_SHOW":
        noShow += 1;
        break;
      case "DECLINED":
        declined += 1;
        break;
      case "CANCELLED":
        cancelled += 1;
        break;
      case "EXPIRED":
        expired += 1;
        break;
    }

    const paidAmount = b.payment?.amountInr ?? (isPaidBooking(b) ? b.totalInr : 0);
    if (b.payment || isPaidBooking(b)) {
      if (paidAmount > 0 || b.payment?.status === "PAID") {
        paidCount += 1;
        grossCollectedInr += paidAmount;
      }
    }

    if (b.refundStatus === "DUE" || b.payment?.status === "REFUND_DUE") {
      refundsDueCount += 1;
      refundsDueInr += b.payment?.amountInr ?? b.totalInr;
    } else if (b.refundStatus === "REFUNDED" || b.payment?.status === "REFUNDED") {
      refundedCount += 1;
      refundedInr += b.payment?.amountInr ?? b.totalInr;
    }
  }

  const netRevenueInr = Math.max(0, grossCollectedInr - refundedInr - refundsDueInr);
  const avgPaidBookingInr = paidCount > 0 ? Math.round(grossCollectedInr / paidCount) : 0;
  const conversionRatePct = bookings.length > 0 ? Math.round(((confirmed + checkedIn + noShow) / bookings.length) * 100) : 0;

  return {
    total: bookings.length,
    requested,
    awaitingPayment,
    confirmed,
    checkedIn,
    noShow,
    declined,
    cancelled,
    expired,
    paidCount,
    grossCollectedInr,
    refundsDueCount,
    refundsDueInr,
    refundedCount,
    refundedInr,
    netRevenueInr,
    pendingPipelineInr,
    avgPaidBookingInr,
    conversionRatePct,
  };
}

export interface GroupSummary {
  key: string;
  label: string;
  count: number;
  revenueInr: number;
  paidCount: number;
}

export function groupByPackage(bookings: AnyTourismBooking[]): GroupSummary[] {
  const map = new Map<string, GroupSummary>();
  for (const b of bookings) {
    const key = b.packageId ?? b.packageTitle;
    const entry = map.get(key) ?? { key, label: b.packageTitle, count: 0, revenueInr: 0, paidCount: 0 };
    entry.count += 1;
    if (b.payment?.status === "PAID" || PAID_STATUSES.has(b.status)) {
      entry.paidCount += 1;
      entry.revenueInr += b.payment?.amountInr ?? b.totalInr;
    }
    map.set(key, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.revenueInr - a.revenueInr || b.count - a.count);
}

export function groupByPartner(bookings: ApiTourismAdminBooking[]): GroupSummary[] {
  const map = new Map<string, GroupSummary>();
  for (const b of bookings) {
    const key = b.partnerId ?? b.partnerName;
    const entry = map.get(key) ?? { key, label: b.partnerName, count: 0, revenueInr: 0, paidCount: 0 };
    entry.count += 1;
    if (b.payment?.status === "PAID" || PAID_STATUSES.has(b.status)) {
      entry.paidCount += 1;
      entry.revenueInr += b.payment?.amountInr ?? b.totalInr;
    }
    map.set(key, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.revenueInr - a.revenueInr || b.count - a.count);
}

export function groupByKind(bookings: AnyTourismBooking[]): GroupSummary[] {
  const map = new Map<ApiTourismKind, GroupSummary>();
  for (const b of bookings) {
    const entry = map.get(b.kind) ?? { key: b.kind, label: kindLabel(b.kind), count: 0, revenueInr: 0, paidCount: 0 };
    entry.count += 1;
    if (b.payment?.status === "PAID" || PAID_STATUSES.has(b.status)) {
      entry.paidCount += 1;
      entry.revenueInr += b.payment?.amountInr ?? b.totalInr;
    }
    map.set(b.kind, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.revenueInr - a.revenueInr || b.count - a.count);
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function groupByMonth(bookings: AnyTourismBooking[], mode: "count" | "revenue"): Array<{ label: string; value: number; key: string }> {
  const map = new Map<string, { label: string; value: number; key: string }>();
  for (const b of bookings) {
    const raw = mode === "revenue" ? (b.payment?.paidAt ?? b.paidAt ?? b.createdAt) : b.createdAt;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) continue;
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    const cur = map.get(ym) ?? { key: ym, label, value: 0 };
    if (mode === "revenue") {
      if (b.payment?.status === "PAID" || PAID_STATUSES.has(b.status)) {
        cur.value += b.payment?.amountInr ?? b.totalInr;
      }
    } else {
      cur.value += 1;
    }
    map.set(ym, cur);
  }
  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
}
