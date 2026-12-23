/**
 * Pure helpers behind GET /admin/payments/analytics: date ranges in India time, zero-filled
 * day/week/month series, distribution statistics and revenue-source classification.
 *
 * Nothing here touches the database, so every rule is unit-tested (test/payment-analytics.spec.ts).
 * The service runs the aggregate queries and hands the grouped rows to these functions.
 */
import { EXPO_STALL_LEDGER_LABEL } from '../../common/constants/vendors';
import { TOURISM_LEDGER_LABEL } from '../tourism/tourism.rules';
import { SPONSOR_LEDGER_LABEL } from '../sponsors/sponsors.rules';

// ------------------------------------------------------------------------------------------------
// Ranges
// ------------------------------------------------------------------------------------------------

export const ANALYTICS_RANGES = ['7d', '30d', '90d', '12m', 'all'] as const;
export type AnalyticsRangePreset = (typeof ANALYTICS_RANGES)[number];
export type AnalyticsRangeKey = AnalyticsRangePreset | 'custom';
export const DEFAULT_ANALYTICS_RANGE: AnalyticsRangePreset = '12m';

/** A custom range may span at most this many days (two years plus a leap day). */
export const MAX_RANGE_DAYS = 732;
/** Daily points are returned only for ranges up to this length (a quarter); longer ranges use weeks/months. */
export const MAX_DAILY_POINTS = 92;

const DAY_MS = 86_400_000;
/** India has no daylight saving, so IST is always UTC+05:30. */
const IST_OFFSET_MS = 330 * 60_000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar day (YYYY-MM-DD) of an instant, in India time. */
export function dayKeyIST(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant an India-time calendar day starts. */
export function istDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - IST_OFFSET_MS);
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** True for a real calendar date (rejects 2026-02-30). */
export function isDayKey(value: unknown): value is string {
  return typeof value === 'string' && DAY_KEY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
}

export interface AnalyticsRangeInput {
  range?: AnalyticsRangePreset;
  from?: string;
  to?: string;
}

export interface ResolvedRange {
  key: AnalyticsRangeKey;
  /** First day included (India time). */
  from: string;
  /** Last day included (India time). */
  to: string;
  days: number;
  /** Query bounds: start inclusive, end exclusive. */
  start: Date;
  end: Date;
}

export class AnalyticsRangeError extends Error {}

/**
 * Turns a preset (`30d`, `12m`, ...) or a custom from/to pair into exact India-time bounds.
 * `earliest` is the first transaction ever, used by `all`; ranges always end today (or `to`).
 */
export function resolveRange(input: AnalyticsRangeInput, now: Date, earliest: Date | null = null): ResolvedRange {
  const today = dayKeyIST(now);
  const make = (key: AnalyticsRangeKey, from: string, to: string): ResolvedRange => ({
    key,
    from,
    to,
    days: daysBetween(from, to) + 1,
    start: istDayStart(from),
    end: istDayStart(addDays(to, 1)),
  });

  if (input.from !== undefined || input.to !== undefined) {
    if (!isDayKey(input.from) || !isDayKey(input.to)) throw new AnalyticsRangeError('Give both a start and an end date (YYYY-MM-DD).');
    if (input.from > input.to) throw new AnalyticsRangeError('The start date must be on or before the end date.');
    if (input.to > today) throw new AnalyticsRangeError('The end date cannot be in the future.');
    if (daysBetween(input.from, input.to) + 1 > MAX_RANGE_DAYS) throw new AnalyticsRangeError(`A date range can be at most ${MAX_RANGE_DAYS} days.`);
    return make('custom', input.from, input.to);
  }

  const preset = input.range ?? DEFAULT_ANALYTICS_RANGE;
  switch (preset) {
    case '7d':
      return make(preset, addDays(today, -6), today);
    case '30d':
      return make(preset, addDays(today, -29), today);
    case '90d':
      return make(preset, addDays(today, -89), today);
    case '12m':
      return make(preset, addDays(addMonths(today, -12), 1), today);
    case 'all': {
      const first = earliest ? dayKeyIST(earliest) : today;
      return make(preset, first < today ? first : today, today);
    }
  }
}

/** The equally long period just before `r`, for period-over-period change. None for "all time". */
export function previousRange(r: ResolvedRange): { from: string; to: string; start: Date; end: Date } | null {
  if (r.key === 'all') return null;
  const to = addDays(r.from, -1);
  const from = addDays(to, -(r.days - 1));
  return { from, to, start: istDayStart(from), end: r.start };
}

/** Relative change in percent, one decimal. Null when there is nothing to compare with. */
export function pctChange(current: number, previous: number | null | undefined): number | null {
  if (previous === null || previous === undefined || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

// ------------------------------------------------------------------------------------------------
// Series
// ------------------------------------------------------------------------------------------------

export interface DailyBucket {
  day: string;
  status: string;
  count: number;
  amount: number;
}

export interface SeriesPoint {
  /** First day of the bucket (YYYY-MM-DD, India time). */
  start: string;
  /** Short display label: "21 Dec", "W51 · 15 Dec", "Dec 2026". */
  label: string;
  /** Captured amount (₹) received in the bucket. */
  revenue: number;
  /** Captured payments in the bucket. */
  count: number;
  /** Amount of payments made in the bucket that were later refunded. */
  refunded: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** Monday of the ISO week containing `day`. */
export function weekStart(day: string): string {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
  return addDays(day, 1 - dow);
}

/** ISO week number (1-53) of the week starting `monday`. */
export function isoWeekNumber(monday: string): number {
  const thursday = addDays(monday, 3);
  const jan1 = `${thursday.slice(0, 4)}-01-01`;
  return Math.floor(daysBetween(jan1, thursday) / 7) + 1;
}

/** Every day from `from` to `to`, zero-filled, from per-day/per-status rows. */
export function dailySeries(rows: DailyBucket[], from: string, to: string): SeriesPoint[] {
  const byDay = new Map<string, SeriesPoint>();
  for (let d = from; d <= to; d = addDays(d, 1)) byDay.set(d, { start: d, label: dayLabel(d), revenue: 0, count: 0, refunded: 0 });
  for (const r of rows) {
    const p = byDay.get(r.day);
    if (!p) continue;
    if (r.status === 'CAPTURED') {
      p.revenue += r.amount;
      p.count += r.count;
    } else if (r.status === 'REFUNDED') {
      p.refunded += r.amount;
    }
  }
  return [...byDay.values()];
}

function rollUp(daily: SeriesPoint[], keyOf: (day: string) => string, labelOf: (key: string) => string): SeriesPoint[] {
  const out = new Map<string, SeriesPoint>();
  for (const p of daily) {
    const key = keyOf(p.start);
    const bucket = out.get(key) ?? { start: key, label: labelOf(key), revenue: 0, count: 0, refunded: 0 };
    bucket.revenue += p.revenue;
    bucket.count += p.count;
    bucket.refunded += p.refunded;
    out.set(key, bucket);
  }
  return [...out.values()];
}

/** ISO weeks (Monday start). Edge weeks hold only the days inside the range. */
export const weeklySeries = (daily: SeriesPoint[]) =>
  rollUp(daily, weekStart, (monday) => `W${String(isoWeekNumber(monday)).padStart(2, '0')} · ${dayLabel(monday)}`);

/** Calendar months. Edge months hold only the days inside the range. */
export const monthlySeries = (daily: SeriesPoint[]) =>
  rollUp(daily, (day) => `${day.slice(0, 7)}-01`, (first) => `${MONTHS[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`);

// ------------------------------------------------------------------------------------------------
// Distribution statistics
// ------------------------------------------------------------------------------------------------

export interface DistributionStats {
  /** Captured payments the statistics describe. */
  count: number;
  mean: number;
  median: number;
  /** The most frequent amount(s); several when tied (at most 3 listed). */
  modes: number[];
  /** How many payments had the modal amount. */
  modeCount: number;
  min: number;
  max: number;
  p25: number;
  p75: number;
  p90: number;
  /** Population standard deviation. */
  stdDev: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Exact statistics from a frequency table (amount → how many payments). Fees are fixed prices, so
 * the table is short however many payments there are; quantiles interpolate linearly between
 * ranks, like PostgreSQL's percentile_cont.
 */
export function distributionStats(freq: Array<{ amount: number; count: number }>): DistributionStats {
  const table = freq.filter((f) => f.count > 0).sort((a, b) => a.amount - b.amount);
  const n = table.reduce((s, f) => s + f.count, 0);
  if (n === 0) return { count: 0, mean: 0, median: 0, modes: [], modeCount: 0, min: 0, max: 0, p25: 0, p75: 0, p90: 0, stdDev: 0 };

  const sum = table.reduce((s, f) => s + f.amount * f.count, 0);
  const mean = sum / n;
  const variance = table.reduce((s, f) => s + f.count * (f.amount - mean) ** 2, 0) / n;

  const valueAtRank = (rank: number) => {
    let seen = 0;
    for (const f of table) {
      seen += f.count;
      if (rank < seen) return f.amount;
    }
    return table[table.length - 1].amount;
  };
  const quantile = (q: number) => {
    const pos = q * (n - 1);
    const lo = valueAtRank(Math.floor(pos));
    const hi = valueAtRank(Math.ceil(pos));
    return round2(lo + (hi - lo) * (pos - Math.floor(pos)));
  };

  const modeCount = Math.max(...table.map((f) => f.count));
  return {
    count: n,
    mean: round2(mean),
    median: quantile(0.5),
    modes: table.filter((f) => f.count === modeCount).slice(0, 3).map((f) => f.amount),
    modeCount,
    min: table[0].amount,
    max: table[table.length - 1].amount,
    p25: quantile(0.25),
    p75: quantile(0.75),
    p90: quantile(0.9),
    stdDev: round2(Math.sqrt(variance)),
  };
}

// ------------------------------------------------------------------------------------------------
// Sources
// ------------------------------------------------------------------------------------------------

export const REVENUE_SOURCES = ['RACE_ENTRIES', 'EXPO_STALLS', 'TOURISM', 'SPONSORSHIPS'] as const;
export type RevenueSource = (typeof REVENUE_SOURCES)[number];

export const SOURCE_LABELS: Record<RevenueSource, string> = {
  RACE_ENTRIES: 'Race entries',
  EXPO_STALLS: 'Expo stalls',
  TOURISM: 'Tourism (collected for partners)',
  SPONSORSHIPS: 'Sponsorships',
};

/**
 * Where a ledger row's money came from. Stall, tourism and sponsorship payments are booked with a fixed
 * "distance" label; everything else (gateway and manual entries) is a race entry.
 */
export function sourceOf(distance: string | null | undefined): RevenueSource {
  const d = (distance ?? '').trim().toLowerCase();
  if (d === EXPO_STALL_LEDGER_LABEL.toLowerCase()) return 'EXPO_STALLS';
  if (d === TOURISM_LEDGER_LABEL.toLowerCase()) return 'TOURISM';
  if (d === SPONSOR_LEDGER_LABEL.toLowerCase()) return 'SPONSORSHIPS';
  return 'RACE_ENTRIES';
}

/** Readable payment method ("BANK_TRANSFER" → "Bank transfer", "UPI" stays "UPI"). */
export function methodLabel(method: string | null | undefined): string {
  const m = (method ?? '').trim().toUpperCase() || 'MANUAL';
  if (['UPI', 'NEFT', 'RTGS', 'IMPS', 'EMI'].includes(m)) return m;
  const words = m.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
