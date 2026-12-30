/**
 * Event facts shown on the participant dashboards. One place to edit dates, times and venues.
 * The API keeps the authoritative race date in backend/src/common/constants/event.ts (RACE_DATE). Keep both in sync.
 *
 * PROVISIONAL: start times, expo hours, briefing time and checkpoint layout are planning defaults until the
 * organizing committee publishes the race handbook. The dashboards label them as provisional.
 */

export const IST_OFFSET = "+05:30";

export const EVENT = {
  name: "Rajgir Marathon 2027",
  shortName: "Rajgir Marathon",
  /** Race day (IST). */
  raceDate: "2027-11-21",
  city: "Rajgir, Nalanda, Bihar",
  startFinish: "Vishwa Shanti Stupa, Ratnagiri Hills",
  expo: {
    venue: "Kund Ground, Rajgir",
    days: [
      { date: "2027-11-19", hours: "10:00 AM - 8:00 PM" },
      { date: "2027-11-20", hours: "10:00 AM - 6:00 PM" },
    ],
  },
  /** How a runner gets their bib and kit. Bib numbers are given out at the expo; admin enters each number from the panel. */
  bibCollection: {
    summary: "You get your bib number and race kit in person at the expo.",
    bring: [
      "An original government photo ID (Aadhaar, passport, driving licence or voter ID)",
      "Your registration number, or the confirmation on your phone",
    ],
    proxy: "Someone collecting for you needs a signed letter from you, a copy of your photo ID and their own original photo ID.",
    raceMorning: "Kits can also be collected at the start venue on race morning.",
  },
  volunteerBriefing: { at: "2027-11-20T15:00:00+05:30", venue: "Rajgir Sports Complex" },
  /** Help lines. Race control is optional until the number is issued. */
  contacts: {
    helpEmail: process.env.NEXT_PUBLIC_CONTACT_RECIPIENT_EMAIL || "rajgirmarathon@gmail.com",
    raceControlPhone: process.env.NEXT_PUBLIC_RACE_CONTROL_PHONE || "",
    nationalEmergency: "112",
    ambulance: "108",
  },
  schedulesProvisional: true,
} as const;

/** GST shown on the registration receipt. Registration fees are GST-inclusive. */
export const TAX = {
  gstRatePercent: 18,
  /** State of the organizer's GST registration: same state = CGST + SGST, otherwise IGST. */
  organizerState: "Bihar",
  organizerLegalName: process.env.NEXT_PUBLIC_ORGANIZER_LEGAL_NAME || "Rajgir Marathon Organizing Committee",
  /** Only when a GSTIN is configured is the document a tax invoice; otherwise it is a payment receipt. */
  organizerGstin: process.env.NEXT_PUBLIC_ORGANIZER_GSTIN || "",
  sacCode: process.env.NEXT_PUBLIC_REGISTRATION_SAC_CODE || "",
} as const;

export interface CategoryOps {
  distance: string;
  /** Gun time "HH:MM" (IST). */
  startTime: string;
  cutoffMinutes: number;
  timed: boolean;
  distanceKm: number;
  /** Timing mats (km) for split capture; the last one is the finish. */
  checkpoints: { label: string; km: number }[];
  /** Bib colour by category, as printed. */
  bibColor: string;
  bibInk: string;
  /** Length of the suggested build-up plan in weeks. */
  planWeeks: number;
  peakWeeklyKm: number;
  peakLongRunKm: number;
}

// Race categories are NOT defined here: they come from the race_categories table (admin console).
// See lib/raceCategory.ts for turning a category row into these race-day details.

/** Gun time for a category (its "HH:MM" start time from the database) as an ISO string in IST. */
export function startDateTime(startTime: string): string {
  return `${EVENT.raceDate}T${startTime}:00${IST_OFFSET}`;
}

/** Age on race day. Same rule as the API (whole years on the race date). */
export function ageOnRaceDay(dateOfBirth: string | Date): number {
  const dob = typeof dateOfBirth === "string" ? new Date(dateOfBirth) : dateOfBirth;
  if (Number.isNaN(dob.getTime())) return 0;
  const [y, m, d] = EVENT.raceDate.split("-").map(Number);
  let age = y - dob.getUTCFullYear();
  const monthDiff = m - 1 - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && d < dob.getUTCDate())) age--;
  return Math.max(0, age);
}

/** Age group used for category prizes and rankings (timed races). */
export function ageCategory(gender: string, age: number, timed: boolean): string {
  const prefix = gender === "Female" ? "Women" : gender === "Male" ? "Men" : "Open";
  if (!timed) return "Open (non-competitive)";
  let band: string;
  if (age < 18) band = "Junior U18";
  else if (age < 35) band = "Open 18-34";
  else if (age < 45) band = "Veterans 35-44";
  else if (age < 55) band = "Veterans 45-54";
  else if (age < 65) band = "Seniors 55-64";
  else band = "Seniors 65+";
  return `${prefix} ${band}`;
}

/** Current time in ms. Server components call this once per request. */
export function nowMs(): number {
  return Date.now();
}

// ---------- Formatting ----------

const IST = "Asia/Kolkata";

export function formatDate(value: string | Date, opts: Intl.DateTimeFormatOptions = {}): string {
  const date = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00${IST_OFFSET}` : value) : value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST, ...opts });
}

export function formatDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: IST,
  });
}

export function formatTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
}

/** "6:00 AM" from "06:00". */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** 3725 -> "1:02:05". */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || !Number.isFinite(totalSeconds)) return "-";
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Pace per km "5:32 /km". */
export function formatPace(seconds: number, km: number): string {
  if (!km || seconds <= 0) return "-";
  const perKm = Math.round(seconds / km);
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, "0")} /km`;
}

export function formatCutoff(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatINR(amount: number, fractionDigits = 0): string {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits })}`;
}

/** Whole days from `now` until race day (IST midnight). Negative once the day has passed; 0 on race day. */
export function daysToRace(now: number = Date.now()): number {
  const race = new Date(`${EVENT.raceDate}T00:00:00${IST_OFFSET}`).getTime();
  return Math.ceil((race - now) / 86_400_000);
}

/** The event facts staff can edit in the admin console. */
export interface EventInfo {
  name: string;
  expo: { venue: string; days: { date: string; hours: string }[] };
}

/** What GET /content/event returns; null where staff have set nothing usable. */
export interface PublishedEventInfo {
  name: string | null;
  raceDate: string | null;
  bibPrintCutoffDate?: string | null;
  expo: { venue: string | null; days: { date: string | null; hours: string | null }[] };
}

/** The published values over the built-in ones, value by value. */
export function mergeEventInfo(published?: PublishedEventInfo | null): EventInfo {
  return {
    name: published?.name || EVENT.name,
    expo: {
      venue: published?.expo?.venue || EVENT.expo.venue,
      days: EVENT.expo.days.map((fallback, i) => ({
        date: published?.expo?.days?.[i]?.date || fallback.date,
        hours: published?.expo?.days?.[i]?.hours || fallback.hours,
      })),
    },
  };
}
