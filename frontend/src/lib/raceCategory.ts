import type { CategoryOps } from "@/lib/event";
import type { ApiRaceLocation } from "@/lib/api";

/**
 * Race categories come from one place: the race_categories table, managed by staff in the admin
 * console (Events). The website never hard-codes which races exist, their fees, minimum ages,
 * start times, cut-offs, capacity or whether they are open.
 *
 * This module turns a category row into everything the pages need. Values that are not stored in
 * the database (timing checkpoints, bib colour, training-plan length) are DERIVED from the stored
 * distance / timing fields, so any category an admin creates (e.g. "35 KM") works everywhere.
 * Descriptive copy for the original races is kept as optional decoration; any other category gets
 * neutral copy built from its own data.
 */

/** The category fields every consumer needs (a public category, an admin row or a runner's category). */
export interface CategorySource {
  distance: string;
  startTime: string;
  cutoffMinutes: number;
  isTimed: boolean;
}

/** Public category as returned by GET /events (open categories only). */
export interface PublicRaceCategory extends CategorySource {
  id: string;
  title: string;
  fee: number;
  minAge: number;
  capacity: number;
  isActive: boolean;
  description?: string | null;
  terrain?: string | null;
  imageUrl?: string | null;
  perks?: string[] | null;
  /** Places still available; 0 means sold out. */
  spotsLeft: number;
  /** Registration window (ISO date-times); null or absent = no limit on that side. */
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
  /** Where the race starts, with a Google Maps directions link (null or absent: not set yet). */
  location?: ApiRaceLocation | null;
}

/** Whether a category takes entries now, by its registration window (mirrors the API rule). */
export type RegistrationState = "OPEN" | "NOT_YET_OPEN" | "CLOSED";

/** A category ready for display: database facts + derived race-day details + presentation copy. */
export interface RaceCategoryView extends PublicRaceCategory {
  ops: CategoryOps;
  soldOut: boolean;
  registrationState: RegistrationState;
  /** Open for entries right now: inside the registration window and not sold out. */
  bookable: boolean;
  /** Why it cannot be booked ("Sold out", "Opens 1 Jan 2027", "Registration closed"); null when bookable. */
  unavailableLabel: string | null;
  badge: string;
  elevation: string;
  inclusions: string[];
}

/** Kilometres from a distance label: "21.1 KM" -> 21.0975, "42.2 KM" -> 42.195, "35 KM" -> 35. */
export function parseDistanceKm(distance: string): number {
  const km = parseFloat(distance.replace(",", "."));
  if (!Number.isFinite(km) || km <= 0) return 0;
  if (Math.abs(km - 42.2) < 0.06) return 42.195;
  if (Math.abs(km - 21.1) < 0.06) return 21.0975;
  return km;
}

/** Bib colours already printed for the original races; other categories take the next free colour. */
const KNOWN_BIB: Record<string, [string, string]> = {
  "42.2": ["#E31B23", "#FFFFFF"],
  "21.1": ["#1D4ED8", "#FFFFFF"],
  "10": ["#15803D", "#FFFFFF"],
  "5": ["#F5A623", "#111827"],
  "3": ["#7C3AED", "#FFFFFF"],
};
const EXTRA_BIB: Array<[string, string]> = [
  ["#0F766E", "#FFFFFF"],
  ["#BE185D", "#FFFFFF"],
  ["#9A3412", "#FFFFFF"],
  ["#334155", "#FFFFFF"],
  ["#4D7C0F", "#FFFFFF"],
];

const kmKey = (distance: string) => String(parseFloat(distance) || distance);

function bibFor(distance: string): [string, string] {
  const known = KNOWN_BIB[kmKey(distance)];
  if (known) return known;
  let hash = 0;
  for (const ch of distance) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA_BIB[hash % EXTRA_BIB.length];
}

/** Timing mats every 5 km, a "Half" mat on routes longer than a half marathon, and the finish. */
function checkpointsFor(km: number, timed: boolean): { label: string; km: number }[] {
  if (!timed || km <= 0) return [];
  const points: { label: string; km: number }[] = [];
  // A mat every 5 km, except within 1.5 km of the finish; on long routes the 20K mat sits at halfway.
  for (let k = 5; k < km - 1.5; k += 5) {
    if (km > 25 && k === 20) points.push({ label: "Half", km: 21.0975 });
    else points.push({ label: `${k}K`, km: k });
  }
  points.push({ label: "Finish", km });
  return points;
}

/** Coach-set training volumes for the original distances; other distances are scaled by formula. */
const KNOWN_LOAD: Record<string, { planWeeks: number; peakWeeklyKm: number; peakLongRunKm: number }> = {
  "42.2": { planWeeks: 16, peakWeeklyKm: 60, peakLongRunKm: 32 },
  "21.1": { planWeeks: 12, peakWeeklyKm: 40, peakLongRunKm: 18 },
  "10": { planWeeks: 8, peakWeeklyKm: 30, peakLongRunKm: 12 },
  "5": { planWeeks: 6, peakWeeklyKm: 20, peakLongRunKm: 7 },
  "3": { planWeeks: 4, peakWeeklyKm: 12, peakLongRunKm: 4 },
};

/** Suggested build-up length and peak volumes, scaled to the distance. */
function trainingLoadFor(distance: string, km: number): { planWeeks: number; peakWeeklyKm: number; peakLongRunKm: number } {
  const known = KNOWN_LOAD[kmKey(distance)];
  if (known) return known;
  const planWeeks = km >= 30 ? 16 : km >= 15 ? 12 : km >= 8 ? 8 : km >= 4 ? 6 : 4;
  const peakWeeklyKm = Math.round(Math.min(70, Math.max(12, km * 1.45 + 2)));
  const peakLongRunKm = Math.round(Math.min(32, Math.max(4, km * 0.78)));
  return { planWeeks, peakWeeklyKm, peakLongRunKm };
}

/** Race-day details for a category, from its database fields. */
export function categoryOps(source: CategorySource): CategoryOps {
  const distanceKm = parseDistanceKm(source.distance);
  const [bibColor, bibInk] = bibFor(source.distance);
  return {
    distance: source.distance,
    startTime: source.startTime,
    cutoffMinutes: source.cutoffMinutes,
    timed: source.isTimed,
    distanceKm,
    checkpoints: checkpointsFor(distanceKm, source.isTimed),
    bibColor,
    bibInk,
    ...trainingLoadFor(source.distance, distanceKm),
  };
}

/** Descriptive copy for the original races (decoration only; facts always come from the database). */
const COPY: Record<string, { badge: string; elevation: string; inclusions: string[] }> = {
  "42.2": {
    badge: "Flagship AIMS Timed",
    elevation: "Rolling Hills & Valley",
    inclusions: ["RFID Timing Chip on Bib", "Official Dry-Fit Race Jersey", "Heavy Finisher Alloy Medal", "Post-Race Hot Recovery Buffet", "Verified Digital E-Certificate", "On-Route Hydration & Energy Fruits"],
  },
  "21.1": {
    badge: "Popular Timed",
    elevation: "Moderate Scenic Incline",
    inclusions: ["RFID Timing Chip on Bib", "Official Dry-Fit Race Jersey", "Heavy Finisher Alloy Medal", "Energy Stations & Electrolytes", "Verified Digital E-Certificate", "Post-Race Breakfast"],
  },
  "10": {
    badge: "Speed Timed Run",
    elevation: "Forested Heritage Trail",
    inclusions: ["RFID Electronic Timing Bib", "Official Technical Running Tee", "Finisher Souvenir Medal", "Post-Race Refreshments", "Digital Certificate"],
  },
  "5": {
    badge: "Non-Timed / Community",
    elevation: "Flat Valley Route",
    inclusions: ["Official Event T-Shirt", "Finisher Souvenir Medal", "Participation E-Certificate", "Heritage Refreshments"],
  },
  "3": {
    badge: "Open for All Ages",
    elevation: "Flat Scenic Circuit",
    inclusions: ["Event Participation Tee", "Fun Run Medal", "Heritage Breakfast Box", "Digital Certificate"],
  },
};

function copyFor(c: PublicRaceCategory) {
  const known = COPY[kmKey(c.distance)];
  const dbPerks = Array.isArray(c.perks) ? c.perks.map((p) => p.trim()).filter(Boolean) : [];
  const defaultInclusions = c.isTimed
    ? ["RFID Timing Chip on Bib", "Official Race T-Shirt", "Finisher Medal", "Digital E-Certificate", "On-Route Hydration"]
    : ["Official Event T-Shirt", "Finisher Medal", "Participation E-Certificate", "Refreshments"];
  return {
    badge: known?.badge ?? (c.isTimed ? "Chip Timed" : "Non-Timed"),
    elevation: c.terrain?.trim() || known?.elevation || "Rajgir heritage route",
    inclusions: dbPerks.length > 0 ? dbPerks : (known?.inclusions ?? defaultInclusions),
  };
}

/**
 * Registration state from the window, evaluated when the page renders (so a cached category list
 * cannot keep a closed race bookable). Same rule as the API, which has the final say.
 */
export function registrationStateOf(
  c: { registrationOpensAt?: string | null; registrationClosesAt?: string | null },
  now: number = Date.now(),
): RegistrationState {
  const opens = c.registrationOpensAt ? Date.parse(c.registrationOpensAt) : NaN;
  const closes = c.registrationClosesAt ? Date.parse(c.registrationClosesAt) : NaN;
  if (Number.isFinite(opens) && now < opens) return "NOT_YET_OPEN";
  if (Number.isFinite(closes) && now >= closes) return "CLOSED";
  return "OPEN";
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Admin form value ("YYYY-MM-DDTHH:MM", a datetime-local input read as IST) to an ISO date-time; "" -> null. */
export function istInputToIso(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00+05:30` : null;
}

/** ISO date-time to the admin form value (datetime-local, in IST); null/invalid -> "". */
export function isoToIstInput(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t + IST_OFFSET_MS).toISOString().slice(0, 16) : "";
}

/** "1 Jan 2027" in IST (the event's time zone). */
export function formatIstDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Display view of a category. `now` is an option object (not a bare number) so that passing this
 * function straight to Array.map cannot turn the element index into the current time.
 */
export function toRaceCategoryView(c: PublicRaceCategory, { now = Date.now() }: { now?: number } = {}): RaceCategoryView {
  const spotsLeft = Math.max(0, Number.isFinite(c.spotsLeft) ? c.spotsLeft : c.capacity);
  const soldOut = spotsLeft === 0;
  const registrationState = registrationStateOf(c, now);
  const unavailableLabel =
    registrationState === "NOT_YET_OPEN"
      ? `Opens ${formatIstDate(c.registrationOpensAt!)}`
      : registrationState === "CLOSED"
        ? "Registration closed"
        : soldOut
          ? "Sold out"
          : null;
  return {
    ...c,
    spotsLeft,
    soldOut,
    registrationState,
    bookable: unavailableLabel === null,
    unavailableLabel,
    ops: categoryOps(c),
    ...copyFor(c),
  };
}

/**
 * Which situation the registration form is in. It decides what step 1 offers:
 * OPEN        at least one race can be booked now (a runner can register for the marathon and pay);
 * OPENS_SOON  races exist but none has opened yet (the runner can only create a profile, then register later);
 * CLOSED      every race is closed or full right now;
 * ENDED       race day has passed;
 * NONE        no races have been announced.
 * In every phase except OPEN the runner can still create their runner profile without a race and pay nothing.
 */
export type RegistrationPhase = "OPEN" | "OPENS_SOON" | "CLOSED" | "ENDED" | "NONE";

export function registrationPhaseOf(
  categories: Array<Pick<RaceCategoryView, "bookable" | "registrationState" | "registrationOpensAt">>,
  raceDate: string,
  now: number = Date.now(),
): { phase: RegistrationPhase; opensAt: string | null } {
  // Race day is over at the end of that day, India time.
  const raceOver = Date.parse(`${raceDate}T23:59:59+05:30`);
  if (Number.isFinite(raceOver) && now > raceOver) return { phase: "ENDED", opensAt: null };
  if (categories.length === 0) return { phase: "NONE", opensAt: null };
  if (categories.some((c) => c.bookable)) return { phase: "OPEN", opensAt: null };
  const opening = categories
    .filter((c) => c.registrationState === "NOT_YET_OPEN" && c.registrationOpensAt)
    .map((c) => c.registrationOpensAt as string)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  if (opening.length) return { phase: "OPENS_SOON", opensAt: opening[0] };
  return { phase: "CLOSED", opensAt: null };
}

/**
 * Where a "Register" link for a race goes: straight to that race when it can be booked, otherwise to
 * the registration form with "choose my race later" (so a closed or full race never pre-selects a
 * different one, and the runner can still sign up and pick a race when one opens).
 */
export function registerHref(c: Pick<RaceCategoryView, "distance" | "bookable">): string {
  return c.bookable ? `/register/runner?distance=${encodeURIComponent(c.distance)}` : "/register/runner?race=later";
}

/**
 * Race details for a runner's own registration, from the category stored with it (start time,
 * cut-off and timing come from the database). If the category could not be loaded the runner still
 * sees their distance, with timing marked as not confirmed rather than borrowed from another race.
 */
export function runnerRaceDetails(r: {
  distance: string;
  raceCategory?: { distance: string; startTime: string; cutoffMinutes: number; isTimed: boolean } | null;
}): { ops: CategoryOps; badge: string; elevation: string; inclusions: string[]; confirmed: boolean } {
  const source: CategorySource = r.raceCategory ?? { distance: r.distance, startTime: "06:00", cutoffMinutes: 0, isTimed: false };
  const ops = categoryOps(source);
  const copy = copyFor({ ...source, id: "", title: "", fee: 0, minAge: 0, capacity: 0, isActive: true, spotsLeft: 0 });
  return { ops, ...copy, confirmed: Boolean(r.raceCategory) };
}

/** Earliest gun time among the categories ("HH:MM"), for the race-day countdown. */
export function firstStartTime(categories: Array<{ startTime: string }>): string | undefined {
  return categories.map((c) => c.startTime).filter((t) => /^\d{2}:\d{2}$/.test(t)).sort()[0];
}

/** Longest race first (the order used everywhere on the site). */
export function sortCategories<T extends { distance: string; fee: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => parseDistanceKm(b.distance) - parseDistanceKm(a.distance) || b.fee - a.fee);
}
