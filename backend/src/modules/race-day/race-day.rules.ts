/**
 * Race locations and race-day arrival: pure rules (no database), shared by the service and the tests.
 *
 * Each race category has a location stored as latitude + longitude (the source of truth), read from the
 * Google Maps link staff paste. Directions links are built from them, and a runner's arrival check compares
 * their phone's GPS position with their own race's location.
 */

/** A runner within this many metres of the race location counts as arrived, unless the race says otherwise. */
export const DEFAULT_CHECK_IN_RADIUS_M = 300;
export const MIN_CHECK_IN_RADIUS_M = 50;
export const MAX_CHECK_IN_RADIUS_M = 5000;

/** Check-in opens this long before the race's start time on race day... */
export const CHECK_IN_OPENS_BEFORE_MIN = 180;
/** ...and closes at the race's cut-off. A phone fix worse than this cannot be trusted at all. */
export const MAX_ACCEPTED_ACCURACY_M = 1000;
/** GPS error tolerated on top of the radius (a crowd or buildings blur the fix). */
export const MAX_ACCURACY_ALLOWANCE_M = 100;

export const ARRIVAL_METHOD = { GPS: 'GPS', STAFF: 'STAFF' } as const;

export const RACE_DAY_HREF = {
  runnerCheckIn: '/dashboard/runner/check-in',
  adminArrivals: '/admin/runner-arrivals',
  adminCategories: '/admin/events',
};

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Straight-line distance in metres between two points (haversine). */
export function distanceMetres(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function isValidLatLng(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && !(latitude === 0 && longitude === 0);
}

/** Opens Google Maps (the app on phones) with directions to the point. */
export function mapsDirectionsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;
}

/** Opens Google Maps showing the point. */
export function mapsViewUrl(p: LatLng): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`;
}

const PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

function pair(lat: string, lng: string): LatLng | null {
  const latitude = Number(lat);
  const longitude = Number(lng);
  return isValidLatLng(latitude, longitude) ? { latitude: Math.round(latitude * 1e7) / 1e7, longitude: Math.round(longitude * 1e7) / 1e7 } : null;
}

/**
 * Coordinates from what staff paste: plain "25.0321, 85.4199" (Google Maps shows this when you tap a
 * pin), or a full Google Maps link. The pin (!3d..!4d..) wins over the map centre (@lat,lng), because
 * the centre is wherever the map was scrolled. Returns null when the text has no coordinates (for
 * example a short maps.app.goo.gl link, which must be resolved first).
 */
export function parseMapsCoordinates(input: string): LatLng | null {
  const text = (input ?? '').trim();
  if (!text) return null;
  const plain = text.match(PAIR);
  if (plain) return pair(plain[1], plain[2]);

  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }

  const pin = decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pin) {
    const p = pair(pin[1], pin[2]);
    if (p) return p;
  }

  try {
    const url = new URL(text);
    for (const key of ['destination', 'query', 'q', 'daddr', 'll', 'center', 'sll']) {
      const value = url.searchParams.get(key);
      const m = value?.match(PAIR);
      if (m) {
        const p = pair(m[1], m[2]);
        if (p) return p;
      }
    }
  } catch {
    /* not a URL */
  }

  const inPath = decoded.match(/\/(?:place|search|dir)\/(?:[^/]*\/)?(-?\d+(?:\.\d+)?),\s*\+?(-?\d+(?:\.\d+)?)/);
  if (inPath) {
    const p = pair(inPath[1], inPath[2]);
    if (p) return p;
  }

  const centre = decoded.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  return centre ? pair(centre[1], centre[2]) : null;
}

/** Hosts a pasted Google Maps link may live on (short links redirect within these). */
const GOOGLE_MAPS_HOST = /^(?:maps\.app\.goo\.gl|goo\.gl|(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?)$/i;

export function isGoogleMapsUrl(input: string): boolean {
  try {
    const url = new URL(input.trim());
    return url.protocol === 'https:' && GOOGLE_MAPS_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

/** A short share link (maps.app.goo.gl/..., goo.gl/maps/...) that has to be followed to find the coordinates. */
export function isShortMapsLink(input: string): boolean {
  try {
    const url = new URL(input.trim());
    return url.protocol === 'https:' && (url.hostname === 'maps.app.goo.gl' || (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps')));
  } catch {
    return false;
  }
}

/** "05:30" on race day (YYYY-MM-DD, IST) as an instant. */
export function raceStartInstant(raceDate: string, startTime: string): Date {
  const time = /^\d{2}:\d{2}$/.test(startTime) ? startTime : '06:00';
  return new Date(`${raceDate}T${time}:00+05:30`);
}

/** When a race's runners can check in: from 3 hours before the start until the cut-off. */
export function checkInWindow(raceDate: string, startTime: string, cutoffMinutes: number): { opensAt: Date; closesAt: Date } {
  const start = raceStartInstant(raceDate, startTime);
  const minute = 60_000;
  return {
    opensAt: new Date(start.getTime() - CHECK_IN_OPENS_BEFORE_MIN * minute),
    closesAt: new Date(start.getTime() + Math.max(cutoffMinutes, 30) * minute),
  };
}

export type WindowState = 'NOT_YET_OPEN' | 'OPEN' | 'CLOSED';

export function windowState(window: { opensAt: Date; closesAt: Date }, now: Date, alwaysOpen = false): WindowState {
  if (alwaysOpen) return 'OPEN';
  if (now < window.opensAt) return 'NOT_YET_OPEN';
  return now <= window.closesAt ? 'OPEN' : 'CLOSED';
}

/** RUNNER_CHECKIN_ALWAYS_OPEN=true opens runner check-in at any time, for testing before race day. */
export function runnerCheckInAlwaysOpen(): boolean {
  return (process.env.RUNNER_CHECKIN_ALWAYS_OPEN ?? '').trim().toLowerCase() === 'true';
}

export type ArrivalVerdict =
  | { status: 'ARRIVED'; distanceM: number }
  | { status: 'TOO_FAR'; distanceM: number; radiusM: number }
  | { status: 'IMPRECISE'; accuracyM: number };

/**
 * Whether a phone position counts as "at the race location". A little GPS error (up to 100 m) is tolerated on
 * top of the radius; a fix worse than 1 km is refused, because it cannot tell the start line from the town.
 */
export function arrivalVerdict(position: LatLng & { accuracyM?: number | null }, place: LatLng & { checkInRadiusM: number }): ArrivalVerdict {
  const accuracy = position.accuracyM != null && Number.isFinite(position.accuracyM) ? Math.max(0, Math.round(position.accuracyM)) : null;
  if (accuracy != null && accuracy > MAX_ACCEPTED_ACCURACY_M) return { status: 'IMPRECISE', accuracyM: accuracy };
  const distanceM = distanceMetres(position, place);
  const allowance = Math.min(accuracy ?? 0, MAX_ACCURACY_ALLOWANCE_M);
  return distanceM <= place.checkInRadiusM + allowance ? { status: 'ARRIVED', distanceM } : { status: 'TOO_FAR', distanceM, radiusM: place.checkInRadiusM };
}

/** A race's location as runners and the public see it; null until staff set coordinates. */
export function publicLocation(c: { locationName: string | null; locationDirections: string | null; latitude: number | null; longitude: number | null }) {
  if (c.latitude == null || c.longitude == null || !isValidLatLng(c.latitude, c.longitude)) return null;
  const point = { latitude: c.latitude, longitude: c.longitude };
  return {
    name: c.locationName,
    directions: c.locationDirections,
    latitude: c.latitude,
    longitude: c.longitude,
    mapsUrl: mapsDirectionsUrl(point),
  };
}
