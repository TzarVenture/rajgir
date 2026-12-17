/**
 * Tourism marketplace rules, kept free of Nest and Prisma so they can be unit-tested on their own:
 * calendar dates, the price of a booking, and how much of a package is still free on each date.
 *
 * Dates are calendar days in India (race-day logistics are local), written as 'YYYY-MM-DD' in the API and stored in
 * DATE columns, which Prisma returns as a Date at UTC midnight.
 */

export const PACKAGE_KINDS = ['STAY', 'PACKAGE', 'TRANSPORT', 'TOUR'] as const;
export type PackageKind = (typeof PACKAGE_KINDS)[number];

export const PACKAGE_STATUS = {
  DRAFT: 'DRAFT',
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  /** Unpublished by staff. The partner can edit and submit it again. */
  HIDDEN: 'HIDDEN',
} as const;

export const BOOKING_STATUS = {
  REQUESTED: 'REQUESTED',
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  NO_SHOW: 'NO_SHOW',
  DECLINED: 'DECLINED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type BookingStatus = (typeof BOOKING_STATUS)[keyof typeof BOOKING_STATUS];

export const ORDER_STATUS = { CREATED: 'CREATED', PAID: 'PAID', REFUND_DUE: 'REFUND_DUE', REFUNDED: 'REFUNDED' } as const;
export const REFUND_STATUS = { DUE: 'DUE', REFUNDED: 'REFUNDED' } as const;

/** How long a partner has to accept or decline a request. */
export const RESPOND_HOURS = 48;
/** How long the guest has to pay once the partner accepted. */
export const PAY_HOURS = 24;
/** Rooms or places in one booking. */
export const MAX_UNITS_PER_BOOKING = 10;
/** Open requests (not yet paid) one guest may have at a time, so nobody can block a partner's whole inventory. */
export const MAX_OPEN_REQUESTS_PER_GUEST = 5;
/** Longest availability window a package may have. */
export const MAX_LISTING_DAYS = 366;
/** Label of tourism payments in the shared payments ledger. */
export const TOURISM_LEDGER_LABEL = 'Tourism booking';

const DAY_MS = 86_400_000;
/** India Standard Time, UTC+5:30 (no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000;

// ---------------------------------------------------------------- dates

/** Parses 'YYYY-MM-DD' into a Date at UTC midnight; null for anything else (including 2027-02-30). */
export function parseDay(value: string | null | undefined): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || dayKey(d) !== value ? null : d;
}

/** 'YYYY-MM-DD' of a DATE value (UTC midnight). */
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

/** Today's date in India, as a DATE value. */
export function todayInIndia(now: Date = new Date()): Date {
  return parseDay(new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10))!;
}

/** The instant a calendar day starts in India (00:00 IST), plus `hours`. */
export function istInstant(day: Date, hours = 0): Date {
  return new Date(day.getTime() - IST_OFFSET_MS + hours * 3_600_000);
}

/** Every date from `start` up to, but not including, `end`. */
export function eachDay(start: Date, end: Date): Date[] {
  const out: Date[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) out.push(d);
  return out;
}

// ---------------------------------------------------------------- pricing

export interface PackageTerms {
  kind: string;
  priceInr: number;
  runnerDiscountPct: number;
  maxGuestsPerUnit: number;
  durationNights: number;
  minNights: number;
  maxNights: number;
  availableFrom: Date;
  availableTo: Date;
}

export interface BookingRequest {
  startDate: string;
  /** Check-out date; STAY only. */
  endDate?: string;
  units: number;
  /** STAY only; for the other kinds every place is one guest. */
  guests?: number;
}

export interface Quote {
  startDate: Date;
  endDate: Date;
  nights: number;
  units: number;
  guests: number;
  unitPriceInr: number;
  discountPct: number;
  subtotalInr: number;
  discountInr: number;
  totalInr: number;
  /** The dates this booking uses up capacity on. */
  days: Date[];
}

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; error: string };

/** What one unit is priced per, in words. */
export function unitLabel(kind: string): string {
  if (kind === 'STAY') return 'room per night';
  if (kind === 'PACKAGE') return 'person';
  return 'seat';
}

/**
 * The price and dates of a booking. Everything is decided here from the stored package (never from the browser):
 * stays are rooms x nights, packages and tours are places x price. Runners with a paid race registration get the
 * package's runner discount.
 */
export function quoteBooking(pkg: PackageTerms, req: BookingRequest, opts: { isRunner: boolean; today: Date }): QuoteResult {
  const start = parseDay(req.startDate);
  if (!start) return { ok: false, error: 'Choose a valid start date.' };
  if (start <= opts.today) return { ok: false, error: 'Bookings must start from tomorrow onwards.' };
  if (!Number.isInteger(req.units) || req.units < 1 || req.units > MAX_UNITS_PER_BOOKING) {
    return { ok: false, error: `Book between 1 and ${MAX_UNITS_PER_BOOKING} ${pkg.kind === 'STAY' ? 'rooms' : 'places'} at a time.` };
  }

  let end: Date;
  let nights: number;
  let guests: number;
  if (pkg.kind === 'STAY') {
    const checkout = parseDay(req.endDate);
    if (!checkout) return { ok: false, error: 'Choose a valid check-out date.' };
    nights = daysBetween(start, checkout);
    if (nights < 1) return { ok: false, error: 'Check-out must be after check-in.' };
    if (nights < pkg.minNights) return { ok: false, error: `This stay needs at least ${pkg.minNights} night${pkg.minNights === 1 ? '' : 's'}.` };
    if (nights > pkg.maxNights) return { ok: false, error: `This stay can be booked for at most ${pkg.maxNights} night${pkg.maxNights === 1 ? '' : 's'}.` };
    end = checkout;
    guests = req.guests ?? req.units;
    if (!Number.isInteger(guests) || guests < 1) return { ok: false, error: 'Enter the number of guests.' };
    const maxGuests = req.units * pkg.maxGuestsPerUnit;
    if (guests > maxGuests) {
      return { ok: false, error: `${req.units} room${req.units === 1 ? '' : 's'} sleep at most ${maxGuests} guest${maxGuests === 1 ? '' : 's'}. Add a room.` };
    }
  } else if (pkg.kind === 'PACKAGE') {
    nights = pkg.durationNights;
    end = addDays(start, Math.max(1, nights));
    guests = req.units;
  } else {
    nights = 0;
    end = addDays(start, 1);
    guests = req.units;
  }

  const days = eachDay(start, end);
  if (days[0] < pkg.availableFrom || days[days.length - 1] > pkg.availableTo) {
    return { ok: false, error: `This is available from ${dayKey(pkg.availableFrom)} to ${dayKey(pkg.availableTo)} only.` };
  }

  const subtotalInr = pkg.kind === 'STAY' ? pkg.priceInr * req.units * nights : pkg.priceInr * req.units;
  const discountPct = opts.isRunner ? pkg.runnerDiscountPct : 0;
  const discountInr = Math.round((subtotalInr * discountPct) / 100);
  return {
    ok: true,
    quote: {
      startDate: start,
      endDate: end,
      nights,
      units: req.units,
      guests,
      unitPriceInr: pkg.priceInr,
      discountPct,
      subtotalInr,
      discountInr,
      totalInr: subtotalInr - discountInr,
      days,
    },
  };
}

// ---------------------------------------------------------------- capacity

export interface BookingLoad {
  status: string;
  startDate: Date;
  endDate: Date;
  units: number;
  respondBy?: Date | null;
  payBy?: Date | null;
}

/**
 * Whether a booking currently uses up capacity. A request holds its places until the partner's deadline, an
 * accepted booking until the payment deadline, and a paid one for good.
 * With `committedOnly`, unanswered requests are ignored (used when the partner accepts or the guest pays).
 */
export function holdsCapacity(b: BookingLoad, now: Date, committedOnly = false): boolean {
  switch (b.status) {
    case BOOKING_STATUS.CONFIRMED:
    case BOOKING_STATUS.CHECKED_IN:
      return true;
    case BOOKING_STATUS.AWAITING_PAYMENT:
      return !b.payBy || b.payBy > now;
    case BOOKING_STATUS.REQUESTED:
      return !committedOnly && (!b.respondBy || b.respondBy > now);
    default:
      return false;
  }
}

/** Places still free on each of `days`, given the bookings that hold capacity. */
export function remainingByDay(days: Date[], capacityPerDay: number, holding: Pick<BookingLoad, 'startDate' | 'endDate' | 'units'>[]): Map<string, number> {
  const left = new Map<string, number>();
  for (const day of days) {
    const used = holding.reduce((sum, b) => (b.startDate <= day && day < b.endDate ? sum + b.units : sum), 0);
    left.set(dayKey(day), Math.max(0, capacityPerDay - used));
  }
  return left;
}

/** The first date that cannot take `units` more, or null when all of them can. */
export function firstFullDay(days: Date[], capacityPerDay: number, holding: Pick<BookingLoad, 'startDate' | 'endDate' | 'units'>[], units: number): string | null {
  for (const [day, left] of remainingByDay(days, capacityPerDay, holding)) {
    if (left < units) return day;
  }
  return null;
}

// ---------------------------------------------------------------- package details

export interface PackageInput {
  kind: string;
  title: string;
  summary: string;
  description: string;
  includes: string[];
  priceInr: number;
  runnerDiscountPct: number;
  capacityPerDay: number;
  maxGuestsPerUnit: number;
  durationNights: number;
  minNights: number;
  maxNights: number;
  availableFrom: string;
  availableTo: string;
  cancellationPolicy: string;
}

/** Cross-field checks the DTO cannot express. Returns the first problem in plain words, or null. */
export function packageProblem(p: PackageInput): string | null {
  if (!(PACKAGE_KINDS as readonly string[]).includes(p.kind)) return 'Choose what kind of offer this is.';
  const from = parseDay(p.availableFrom);
  const to = parseDay(p.availableTo);
  if (!from || !to) return 'Enter valid "available from" and "available to" dates.';
  if (to < from) return '"Available to" must be on or after "available from".';
  if (daysBetween(from, to) + 1 > MAX_LISTING_DAYS) return `A listing can cover at most ${MAX_LISTING_DAYS} days.`;
  if (p.kind === 'STAY' && p.minNights > p.maxNights) return 'Minimum nights cannot be more than maximum nights.';
  if (p.kind === 'PACKAGE' && p.durationNights > 0 && daysBetween(from, to) + 1 < p.durationNights) {
    return 'The availability window is shorter than the package itself.';
  }
  return null;
}

/** Edits that change what guests are buying need staff review again; capacity changes alone do not. */
export const REVIEWED_FIELDS = [
  'kind',
  'title',
  'summary',
  'description',
  'includes',
  'priceInr',
  'runnerDiscountPct',
  'maxGuestsPerUnit',
  'durationNights',
  'minNights',
  'maxNights',
  'availableFrom',
  'availableTo',
  'cancellationPolicy',
] as const;
