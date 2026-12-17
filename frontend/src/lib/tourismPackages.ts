import type { BadgeTone } from "@/components/ui/Badge";
import type { ApiTourismBookingStatus, ApiTourismKind, ApiTourismPackage, ApiTourismPackageStatus } from "@/lib/api";

/**
 * Words, formats and the price preview for the tourism marketplace. The API decides the real price and
 * availability; everything here is only for display, so it must match the API's rules (tourism.rules.ts).
 */

export const TOURISM_KINDS: { value: ApiTourismKind; label: string; hint: string }[] = [
  { value: "STAY", label: "Stay", hint: "A room type, priced per room per night." },
  { value: "PACKAGE", label: "Stay package", hint: "A bundle (stay, meals, tours) priced per person for a fixed number of nights." },
  { value: "TRANSPORT", label: "Transport", hint: "Airport / station transfer or shuttle, priced per seat for one date." },
  { value: "TOUR", label: "Guided tour", hint: "A guided visit or activity, priced per person for one date." },
];

export const kindLabel = (kind: string): string => TOURISM_KINDS.find((k) => k.value === kind)?.label ?? kind;

export const PACKAGE_STATUS: Record<ApiTourismPackageStatus, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  PENDING: { label: "In review", tone: "warning" },
  APPROVED: { label: "Live", tone: "success" },
  REJECTED: { label: "Changes needed", tone: "error" },
  HIDDEN: { label: "Hidden by organisers", tone: "error" },
};

export const BOOKING_STATUS: Record<ApiTourismBookingStatus, { label: string; tone: BadgeTone }> = {
  REQUESTED: { label: "Waiting for partner", tone: "warning" },
  AWAITING_PAYMENT: { label: "Accepted: pay now", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  CHECKED_IN: { label: "Checked in", tone: "success" },
  NO_SHOW: { label: "No-show", tone: "neutral" },
  DECLINED: { label: "Declined", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};

/** Statuses a guest still has to act on or wait for. */
export const OPEN_BOOKING_STATUSES: ApiTourismBookingStatus[] = ["REQUESTED", "AWAITING_PAYMENT", "CONFIRMED", "CHECKED_IN"];

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

/** 'YYYY-MM-DD' -> 'Sat, 20 Nov 2027' (the date as written, never shifted by the viewer's time zone). */
export function formatDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** An instant (ISO) in India time, e.g. '18 Nov 2027, 2:30 pm'. */
export function formatInstant(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export function addDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nightsBetween(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 86_400_000);
}

/** '₹3,000 / room per night' */
export function priceLine(pkg: Pick<ApiTourismPackage, "priceInr" | "unitLabel">): string {
  return `${formatInr(pkg.priceInr)} / ${pkg.unitLabel}`;
}

/** Short description of the dates a booking covers. */
export function bookingDates(b: { kind: string; startDate: string; endDate: string; nights: number }): string {
  if (b.kind === "STAY") return `${formatDay(b.startDate)} → ${formatDay(b.endDate)} (${b.nights} night${b.nights === 1 ? "" : "s"})`;
  if (b.kind === "PACKAGE" && b.nights > 0) return `${formatDay(b.startDate)} → ${formatDay(b.endDate)} (${b.nights} night${b.nights === 1 ? "" : "s"})`;
  return formatDay(b.startDate);
}

export interface PriceEstimate {
  nights: number;
  units: number;
  subtotal: number;
  discount: number;
  total: number;
  /** Why the selection cannot be booked, in plain words (null when fine). */
  problem: string | null;
}

/**
 * Live price preview of the booking form. Same rules as the API's quoteBooking; the API recomputes the price and
 * checks availability when the request is sent.
 */
export function estimatePrice(
  pkg: Pick<ApiTourismPackage, "kind" | "priceInr" | "runnerDiscountPct" | "durationNights" | "minNights" | "maxNights" | "maxGuestsPerUnit" | "availableFrom" | "availableTo">,
  sel: { startDate: string; endDate?: string; units: number; guests?: number },
  opts: { runnerDiscount: boolean } = { runnerDiscount: false },
): PriceEstimate {
  const units = Math.max(1, Math.floor(sel.units || 1));
  let nights = 0;
  let lastNight = sel.startDate;
  let problem: string | null = null;

  if (!sel.startDate) problem = "Choose a date.";
  else if (pkg.kind === "STAY") {
    nights = sel.endDate ? nightsBetween(sel.startDate, sel.endDate) : 0;
    lastNight = sel.endDate ? addDay(sel.endDate, -1) : sel.startDate;
    if (!sel.endDate || nights < 1) problem = "Choose a check-out date after check-in.";
    else if (nights < pkg.minNights) problem = `Minimum stay is ${pkg.minNights} night${pkg.minNights === 1 ? "" : "s"}.`;
    else if (nights > pkg.maxNights) problem = `Maximum stay is ${pkg.maxNights} night${pkg.maxNights === 1 ? "" : "s"}.`;
    else if ((sel.guests ?? units) > units * pkg.maxGuestsPerUnit) problem = `${units} room${units === 1 ? "" : "s"} sleep at most ${units * pkg.maxGuestsPerUnit}.`;
  } else if (pkg.kind === "PACKAGE") {
    nights = pkg.durationNights;
    lastNight = addDay(sel.startDate, Math.max(1, nights) - 1);
  }
  if (!problem && (sel.startDate < pkg.availableFrom || lastNight > pkg.availableTo)) {
    problem = `Available ${formatDay(pkg.availableFrom)} to ${formatDay(pkg.availableTo)}.`;
  }

  const subtotal = pkg.kind === "STAY" ? pkg.priceInr * units * Math.max(nights, 0) : pkg.priceInr * units;
  const discount = opts.runnerDiscount ? Math.round((subtotal * pkg.runnerDiscountPct) / 100) : 0;
  return { nights, units, subtotal, discount, total: subtotal - discount, problem };
}

/** What the guest should know or do next, for each status. */
export function guestNextStep(status: ApiTourismBookingStatus): string {
  switch (status) {
    case "REQUESTED":
      return "The partner will accept or decline your request. Nothing has been charged.";
    case "AWAITING_PAYMENT":
      return "The partner accepted. Pay before the deadline to confirm your booking.";
    case "CONFIRMED":
      return "You're booked. Show your booking reference on arrival.";
    case "CHECKED_IN":
      return "Enjoy your stay in Rajgir!";
    case "DECLINED":
      return "The partner could not take this booking. Nothing was charged; try other dates or another stay.";
    case "EXPIRED":
      return "This request expired without being completed. Nothing was charged unless shown below.";
    case "CANCELLED":
      return "This booking was cancelled.";
    case "NO_SHOW":
      return "Marked as a no-show by the partner.";
  }
}
