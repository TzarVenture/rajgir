/**
 * Race venues on the website: Google Maps links built from coordinates, and plain-words distances and
 * check-in times. The API decides arrival (race-day.rules.ts); this is only for display.
 */

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Opens Google Maps (the app on phones) with directions to the point. */
export function mapsDirectionsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;
}

/** Opens Google Maps showing the point (to check a pin is in the right place). */
export function mapsViewUrl(p: LatLng): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`;
}

/** A small embedded map of the point (no API key needed). */
export function mapsEmbedUrl(p: LatLng, zoom = 16): string {
  return `https://maps.google.com/maps?q=${p.latitude},${p.longitude}&z=${zoom}&output=embed`;
}

/** 240 -> "240 m", 2380 -> "2.4 km". */
export function formatMetres(m: number): string {
  if (!Number.isFinite(m)) return "";
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

/** An instant in India time: "21 Nov, 2:30 am". */
export function formatIstTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** "25.0321" -> 25.0321; anything that is not a usable coordinate -> null. */
export function parseCoordinate(value: string, kind: "latitude" | "longitude"): number | null {
  const text = value.trim();
  if (!/^-?\d{1,3}(\.\d{1,7})?$/.test(text)) return null;
  const n = Number(text);
  const max = kind === "latitude" ? 90 : 180;
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}
