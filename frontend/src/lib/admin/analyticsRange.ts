import type { AnalyticsRangePreset, AnalyticsRangeQuery, ApiPaymentAnalytics } from "@/lib/api";

/**
 * Date range of the admin Revenue and Analytics pages, carried in the URL (?range=90d or
 * ?from=2026-11-01&to=2026-11-30) so a view can be bookmarked and shared. The backend validates
 * again; this only keeps an obviously broken URL from turning the whole page into an error.
 */
export const RANGE_PRESETS: ReadonlyArray<{ key: AnalyticsRangePreset; label: string; long: string }> = [
  { key: "7d", label: "7D", long: "last 7 days" },
  { key: "30d", label: "30D", long: "last 30 days" },
  { key: "90d", label: "90D", long: "last 90 days" },
  { key: "12m", label: "12M", long: "last 12 months" },
  { key: "all", label: "All", long: "all time" },
];

export const DEFAULT_RANGE: AnalyticsRangePreset = "12m";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads the range from page search params. Unknown or half-given values fall back to the default. */
export function parseAnalyticsRange(params: SearchParams | undefined): AnalyticsRangeQuery {
  const from = first(params?.from);
  const to = first(params?.to);
  if (isDay(from) && isDay(to) && from <= to) return { from, to };
  const range = first(params?.range);
  const preset = RANGE_PRESETS.find((p) => p.key === range);
  return preset && preset.key !== DEFAULT_RANGE ? { range: preset.key } : {};
}

/** "?range=30d" / "?from=..&to=.." for links; empty for the default range. */
export function rangeHref(path: string, query: AnalyticsRangeQuery): string {
  const qs = new URLSearchParams();
  if (query.from && query.to) {
    qs.set("from", query.from);
    qs.set("to", query.to);
  } else if (query.range && query.range !== DEFAULT_RANGE) {
    qs.set("range", query.range);
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "21 Dec 2026" from "2026-12-21" (no time zone arithmetic: the day is already India time). */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Human description of the loaded range: "Last 30 days (23 Nov – 22 Dec 2026)". */
export function describeRange(range: ApiPaymentAnalytics["range"]): string {
  const span = `${formatDay(range.from)} – ${formatDay(range.to)}`;
  if (range.key === "custom") return span;
  const preset = RANGE_PRESETS.find((p) => p.key === range.key);
  const name = preset ? preset.long.charAt(0).toUpperCase() + preset.long.slice(1) : "Selected range";
  return `${name} (${span})`;
}

/** Caption under a period-over-period change: "vs previous 30 days". */
export function comparisonCaption(range: ApiPaymentAnalytics["range"]): string {
  if (!range.previous) return "for comparison";
  return range.days === 1 ? "vs previous day" : `vs previous ${range.days} days`;
}
