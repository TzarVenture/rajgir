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
] as const;

export const EVENT_SETTING_KEYS: readonly string[] = EVENT_SETTING_DEFAULTS.map((s) => s.key);

const DATE_KEYS: readonly string[] = ['race_date', 'expo_day1_date', 'expo_day2_date'];

/** A real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Why a value cannot be saved for this key, or null when it can. */
export function eventSettingError(key: string, value: string): string | null {
  return DATE_KEYS.includes(key) && !isIsoDate(value) ? `${key} must be a date written as YYYY-MM-DD.` : null;
}

export interface PublicEventInfo {
  name: string | null;
  raceDate: string | null;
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
    expo: {
      venue: read('expo_venue'),
      days: [1, 2].map((n) => ({ date: read(`expo_day${n}_date`), hours: read(`expo_day${n}_hours`) })),
    },
  };
}
