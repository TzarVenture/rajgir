import type { BadgeTone } from "@/components/ui/Badge";
import type { ApiTourismBookingStatus, ApiTourismKind, ApiTourismPackage, ApiTourismPackageStatus } from "@/lib/api";

/**
 * Words, formats and the price preview for the tourism marketplace. The API decides the real price and
 * availability; everything here is only for display, so it must match the API's rules (tourism.rules.ts).
 */

export const TOURISM_KINDS: { value: ApiTourismKind; label: string; hint: string }[] = [
  { value: "STAY", label: "Hotel / Room Stay", hint: "Book rooms only (priced per room, per night)." },
  { value: "PACKAGE", label: "Complete Travel Package", hint: "All-in-one bundle: travel, stay, meals & sightseeing (priced per person)." },
  { value: "TRANSPORT", label: "Airport / Station Transfer", hint: "Pickup, drop-off, or shuttle (priced per seat)." },
  { value: "TOUR", label: "Sightseeing Tour", hint: "Day trip or guided local visit (priced per person)." },
  { value: "OTHER", label: "Other Experience", hint: "Custom hospitality or event service." },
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

// ---------------------------------------------------------------- amenities, documents, ratings, filters

/** Same keys as the API's TOURISM_AMENITIES. */
export const AMENITIES: { value: string; label: string }[] = [
  { value: "AC", label: "AC" },
  { value: "WIFI", label: "Wi-Fi" },
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "PARKING", label: "Parking" },
  { value: "HOT_WATER", label: "Hot water" },
  { value: "POWER_BACKUP", label: "Power backup" },
  { value: "RESTAURANT", label: "Restaurant" },
  { value: "ROOM_SERVICE", label: "Room service" },
  { value: "TV", label: "TV" },
  { value: "LIFT", label: "Lift" },
  { value: "WHEELCHAIR_ACCESS", label: "Wheelchair access" },
  { value: "LAUNDRY", label: "Laundry" },
  { value: "AIRPORT_PICKUP", label: "Airport / station pickup" },
  { value: "RACE_SHUTTLE", label: "Race-morning shuttle" },
  { value: "EARLY_BREAKFAST", label: "Early race-day breakfast" },
  { value: "LATE_CHECKOUT", label: "Late check-out" },
];

export const amenityLabel = (v: string): string => AMENITIES.find((a) => a.value === v)?.label ?? v;

/** Same keys as the API's PARTNER_DOC_TYPES. */
export const PARTNER_DOC_TYPES: { value: string; label: string }[] = [
  { value: "GST", label: "GST certificate" },
  { value: "TRADE_LICENCE", label: "Trade licence" },
  { value: "HOTEL_REGISTRATION", label: "Hotel / tourism registration" },
  { value: "ID_PROOF", label: "Owner ID proof" },
  { value: "FIRE_NOC", label: "Fire safety NOC" },
  { value: "OTHER", label: "Other document" },
];

export const docTypeLabel = (v: string): string => PARTNER_DOC_TYPES.find((d) => d.value === v)?.label ?? v;

/** '4.5 ★ (12)' or '' without ratings. */
export function ratingLine(r: { average: number | null; count: number } | undefined): string {
  if (!r || !r.count || r.average == null) return "";
  return `${r.average.toFixed(1)} ★ (${r.count})`;
}

export function stars(n: number): string {
  const k = Math.max(0, Math.min(5, Math.round(n)));
  return "★".repeat(k) + "☆".repeat(5 - k);
}

export type TourismSort = "recommended" | "price-asc" | "price-desc" | "distance" | "rating";

export interface TourismFilters {
  kind: string;
  maxPrice: number | null;
  maxDistanceKm: number | null;
  date: string;
  amenities: string[];
  sort: TourismSort;
}

export const DEFAULT_FILTERS: TourismFilters = { kind: "", maxPrice: null, maxDistanceKm: null, date: "", amenities: [], sort: "recommended" };

/** Applies the public page's filters and sort (the list is small: at most a few hundred live offers). */
export function filterPackages<T extends Pick<ApiTourismPackage, "kind" | "priceInr" | "availableFrom" | "availableTo" | "amenities" | "featured" | "rating"> & {
  partner: Pick<ApiTourismPackage["partner"], "distanceKm" | "amenities">;
}>(rows: T[], f: TourismFilters): T[] {
  const out = rows.filter((p) => {
    if (f.kind && p.kind !== f.kind) return false;
    if (f.maxPrice != null && p.priceInr > f.maxPrice) return false;
    if (f.maxDistanceKm != null && (p.partner.distanceKm == null || p.partner.distanceKm > f.maxDistanceKm)) return false;
    if (f.date && (f.date < p.availableFrom || f.date > p.availableTo)) return false;
    if (f.amenities.length) {
      const has = new Set([...(p.amenities ?? []), ...(p.partner.amenities ?? [])]);
      if (!f.amenities.every((a) => has.has(a))) return false;
    }
    return true;
  });
  const dist = (p: T) => p.partner.distanceKm ?? Number.POSITIVE_INFINITY;
  const sorters: Record<TourismSort, (a: T, b: T) => number> = {
    recommended: (a, b) => Number(b.featured) - Number(a.featured) || a.priceInr - b.priceInr,
    "price-asc": (a, b) => a.priceInr - b.priceInr,
    "price-desc": (a, b) => b.priceInr - a.priceInr,
    distance: (a, b) => dist(a) - dist(b) || a.priceInr - b.priceInr,
    rating: (a, b) => (b.rating?.average ?? 0) - (a.rating?.average ?? 0) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0),
  };
  return [...out].sort(sorters[f.sort]);
}

/** Rows to a CSV string (quotes every cell; guards against spreadsheet formula injection). */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let t = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

/** Case-insensitive match of the search text against any of the given fields. */
export function matchesText(q: string, ...fields: (string | number | null | undefined)[]): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => f != null && String(f).toLowerCase().includes(needle));
}

/** Whether [start, end] (YYYY-MM-DD) overlaps the chosen date range (either end may be empty). */
export function overlapsRange(start: string, end: string, from: string, to: string): boolean {
  if (from && end < from) return false;
  if (to && start > to) return false;
  return true;
}

/**
 * Validates that a string is a genuine HTTPS Google Maps URL (same rules as the backend's googleMapsUrlProblem).
 * Returns a plain-English error message, or null when valid.
 */
export function googleMapsUrlProblem(raw: string | null | undefined, opts: { required?: boolean } = {}): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return opts.required ? "Enter a Google Maps link for this package." : null;
  }
  if (value.length > 500) {
    return "Google Maps link must be 500 characters or fewer.";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a valid Google Maps link starting with https:// (for example https://maps.app.goo.gl/... or https://www.google.com/maps/...).";
  }
  if (url.protocol !== "https:") {
    return "Google Maps link must start with https://.";
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const isShortShare = host === "maps.app.goo.gl" && path.length > 1;
  const isLegacyShort = host === "goo.gl" && path.startsWith("/maps");
  const isMapsSubdomain = host === "maps.google.com" || host === "maps.google.co.in";
  const isGoogleMapsPath = (host === "google.com" || host === "www.google.com" || host === "google.co.in" || host === "www.google.co.in") && path.startsWith("/maps");
  if (!isShortShare && !isLegacyShort && !isMapsSubdomain && !isGoogleMapsPath) {
    return "Use a valid Google Maps link (maps.app.goo.gl, goo.gl/maps, or google.com/maps).";
  }
  return null;
}

/** Best Google Maps link for a package or booking: explicit package link first, else coordinates fallback. */
export function googleMapsHref(
  mapsUrl: string | null | undefined,
  coords?: { latitude?: number | null; longitude?: number | null } | null,
): string | null {
  const cleaned = (mapsUrl ?? "").trim();
  if (cleaned && !googleMapsUrlProblem(cleaned, { required: false })) return cleaned;
  if (coords && coords.latitude != null && coords.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`;
  }
  return null;
}

export const PACKAGE_REPORT_CATEGORIES: { value: "MISLEADING_DETAILS" | "WRONG_PRICE_OR_LOCATION" | "SCAM_OR_FRAUD" | "INAPPROPRIATE_CONTENT" | "OTHER"; label: string }[] = [
  { value: "MISLEADING_DETAILS", label: "Misleading details or photos" },
  { value: "WRONG_PRICE_OR_LOCATION", label: "Wrong price or Google Maps link" },
  { value: "SCAM_OR_FRAUD", label: "Suspicious / possible scam" },
  { value: "INAPPROPRIATE_CONTENT", label: "Inappropriate content" },
  { value: "OTHER", label: "Other issue" },
];

export const packageReportCategoryLabel = (value: string): string =>
  PACKAGE_REPORT_CATEGORIES.find((c) => c.value === value)?.label ?? value.replace(/_/g, " ");


