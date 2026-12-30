/**
 * Numeric bib number ranges grouped by race category.
 * Admins can optionally override any range in `platform_settings` using key
 * `bib_range_<DISTANCE>` (for example: `bib_range_10K = "20001-29999"`).
 */
export interface BibRange {
  start: number;
  end: number;
  label: string;
}

const DEFAULT_RANGES: Array<{ match: RegExp; start: number; end: number }> = [
  { match: /^2(\.\d+)?K$/i, start: 1001, end: 4999 },
  { match: /^3(\.\d+)?K$/i, start: 5001, end: 9999 },
  { match: /^5(\.\d+)?K$/i, start: 10001, end: 19999 },
  { match: /^10(\.\d+)?K$/i, start: 20001, end: 29999 },
  { match: /^21(\.\d+)?K$/i, start: 30001, end: 39999 },
  { match: /^42(\.\d+)?K$/i, start: 40001, end: 49999 },
  { match: /^15(\.\d+)?K$/i, start: 50001, end: 59999 },
  { match: /^35(\.\d+)?K$/i, start: 60001, end: 69999 },
  { match: /^7(\.\d+)?K$/i, start: 70001, end: 79999 },
];

const FALLBACK_RANGE: BibRange = { start: 100001, end: 999999, label: 'general' };

/** Normalizes a category distance string or common race title (e.g. "10 KM", "Half Marathon") for range matching & settings keys. */
export function normalizeDistanceKey(distance: string | null | undefined): string {
  const raw = (distance ?? '').toUpperCase().trim();
  if (/HALF\s*MARATHON/.test(raw)) return '21.1K';
  if (/FULL\s*MARATHON/.test(raw)) return '42.2K';
  if (/DREAM\s*RUN/.test(raw)) return '5K';
  if (/FUN\s*RUN/.test(raw)) return '2K';
  const kmMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:K|KM)\b/);
  if (kmMatch) return `${kmMatch[1]}K`;
  return raw.replace(/\s+/g, '').replace(/KM$/i, 'K');
}

/** Parses a `"start-end"` setting value; returns null if invalid or outside 4–6 digits. */
export function parseBibRangeSetting(value: string | null | undefined, label: string): BibRange | null {
  if (!value) return null;
  const m = value.trim().match(/^(\d{4,6})\s*[-–]\s*(\d{4,6})$/);
  if (!m) return null;
  const start = Number.parseInt(m[1], 10);
  const end = Number.parseInt(m[2], 10);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null;
  return { start, end, label };
}

/** Returns the numeric bib range for a race category distance, preferring an explicit platform_settings override. */
export function resolveBibRange(distance: string | null | undefined, overrideValue?: string | null): BibRange {
  const key = normalizeDistanceKey(distance);
  const label = distance?.trim() || key || 'race';
  const parsed = parseBibRangeSetting(overrideValue, label);
  if (parsed) return parsed;
  const hit = DEFAULT_RANGES.find((r) => r.match.test(key));
  if (hit) return { start: hit.start, end: hit.end, label };
  return { ...FALLBACK_RANGE, label };
}

export function isBibInRange(bibNumber: string, range: BibRange): boolean {
  if (!/^\d{4,6}$/.test(bibNumber)) return false;
  const num = Number.parseInt(bibNumber, 10);
  return num >= range.start && num <= range.end;
}

/** Returns candidate `platform_settings` keys for a race distance (e.g. 21.1K also checks `bib_range_21K`). */
export function bibRangeKeyAliases(distance: string | null | undefined): string[] {
  const norm = normalizeDistanceKey(distance);
  if (!norm) return [];
  const keys = [`bib_range_${norm}`];
  const intMatch = norm.match(/^(\d+)\.\d+K$/);
  if (intMatch) keys.push(`bib_range_${intMatch[1]}K`);
  return keys;
}
