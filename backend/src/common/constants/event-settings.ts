/**
 * Event facts staff edit in the admin console (platform_settings) and the website shows to runners.
 * Only these keys are ever published (GET /content/event).
 */
export const EVENT_SETTING_DEFAULTS = [
  { key: 'event_name', value: 'Rajgir Marathon 2027', description: 'Event name shown to runners' },
  { key: 'race_date', value: '2027-11-21', description: 'Race day (YYYY-MM-DD). The website and API still use their own configured date' },
  { key: 'expo_venue', value: 'Kund Ground, Rajgir', description: 'Where the expo and bib collection are held' },
  { key: 'expo_day1_date', value: '2027-11-19', description: 'First expo day (YYYY-MM-DD)' },
  { key: 'expo_day1_hours', value: '10:00 AM - 8:00 PM', description: 'Opening hours on the first expo day' },
  { key: 'expo_day2_date', value: '2027-11-20', description: 'Second expo day (YYYY-MM-DD)' },
  { key: 'expo_day2_hours', value: '10:00 AM - 6:00 PM', description: 'Opening hours on the second expo day' },
  {
    key: 'bib_print_cutoff_date',
    value: '2027-11-10',
    description: 'Bib print cutoff (YYYY-MM-DD). Before this date runners can edit bib name & race; after it, edits lock for printing.',
  },
] as const;

export const EVENT_SETTING_KEYS: readonly string[] = EVENT_SETTING_DEFAULTS.map((s) => s.key);

const DATE_KEYS: readonly string[] = ['race_date', 'expo_day1_date', 'expo_day2_date', 'bib_print_cutoff_date'];

/** A real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Why a value cannot be saved for this key, or null when it can. */
export function eventSettingError(key: string, value: string): string | null {
  if (DATE_KEYS.includes(key) && !isIsoDate(value)) {
    return `${key} must be a date written as YYYY-MM-DD.`;
  }
  if (key.startsWith('bib_range_')) {
    const m = value.trim().match(/^(\d{4,6})\s*[-–]\s*(\d{4,6})$/);
    if (!m) return `${key} must be a 4–6 digit range written as START-END (for example 20001-29999).`;
    const start = Number.parseInt(m[1], 10);
    const end = Number.parseInt(m[2], 10);
    if (start >= end) return `${key} start (${start}) must be less than end (${end}).`;
  }
  return null;
}

/** True when the current IST date is after the configured YYYY-MM-DD bib print cutoff date. */
export function isBibPrintCutoffPassed(value: string | null | undefined, now = new Date()): boolean {
  const clean = value?.trim();
  if (!clean || !isIsoDate(clean)) return false;
  const endOfCutoffIst = new Date(`${clean}T23:59:59.999+05:30`);
  return now.getTime() > endOfCutoffIst.getTime();
}

export interface PublicEventInfo {
  name: string | null;
  raceDate: string | null;
  bibPrintCutoffDate: string | null;
  expo: { venue: string | null; days: Array<{ date: string | null; hours: string | null }> };
}

/** The published shape. A missing or unreadable value is null, and the website keeps its own default. */
export function toPublicEventInfo(rows: Array<{ key: string; value: string }>): PublicEventInfo {
  const read = (key: string) => {
    const value = rows.find((r) => r.key === key)?.value.trim();
    return value && !eventSettingError(key, value) ? value : null;
  };
  return {
    name: read('event_name'),
    raceDate: read('race_date'),
    bibPrintCutoffDate: read('bib_print_cutoff_date'),
    expo: {
      venue: read('expo_venue'),
      days: [1, 2].map((n) => ({ date: read(`expo_day${n}_date`), hours: read(`expo_day${n}_hours`) })),
    },
  };
}
