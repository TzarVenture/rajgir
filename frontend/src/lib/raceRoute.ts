/**
 * Race course maps (client + server safe): types, labels and the small amount of geometry the website and the
 * admin route editor need. The API does the authoritative work (simplify, mapped distance, course type, km of
 * each point, Google Maps link); this mirrors it for previews before saving.
 */

export type LatLng = [number, number];

export const ROUTE_POINT_TYPES = ["WATER", "MEDICAL", "TOILET", "CHEER", "LANDMARK", "TURNAROUND", "INFO", "OTHER"] as const;
export type RoutePointType = (typeof ROUTE_POINT_TYPES)[number];
export type RouteKind = "LOOP" | "OUT_AND_BACK" | "POINT_TO_POINT";

export interface ApiRoutePoint {
  id: string;
  type: RoutePointType;
  name: string;
  lat: number;
  lng: number;
  km: number;
}

/** GET /events/routes (website) and GET admin/events/:id/route (editor). */
export interface ApiRaceRoute {
  categoryId: string;
  distance: string;
  title: string;
  fallbackImageUrl: string | null;
  path: LatLng[] | null;
  distanceM: number | null;
  kind: RouteKind | null;
  points: ApiRoutePoint[];
  /** Editor only. */
  fileName?: string | null;
  updatedAt: string | null;
  googleMapsUrl: string | null;
}

export const POINT_META: Record<RoutePointType, { label: string; plural: string; color: string; glyph: string }> = {
  WATER: { label: "Water station", plural: "Water stations", color: "#0284C7", glyph: "W" },
  MEDICAL: { label: "Medical", plural: "Medical posts", color: "#DC2626", glyph: "+" },
  TOILET: { label: "Toilets", plural: "Toilets", color: "#7C3AED", glyph: "T" },
  CHEER: { label: "Cheering zone", plural: "Cheering zones", color: "#EA580C", glyph: "♪" },
  LANDMARK: { label: "Landmark", plural: "Landmarks", color: "#B45309", glyph: "★" },
  TURNAROUND: { label: "Turnaround", plural: "Turnarounds", color: "#0F172A", glyph: "↺" },
  INFO: { label: "Point of interest", plural: "Points of interest", color: "#DB2777", glyph: "i" },
  OTHER: { label: "Other", plural: "Other points", color: "#475569", glyph: "•" },
};

export const ROUTE_KIND_LABEL: Record<RouteKind, string> = {
  LOOP: "Loop",
  OUT_AND_BACK: "Out and back",
  POINT_TO_POINT: "Point to point",
};

/** Official distance in km from the category's distance text ("42.2 KM" → 42.195 for the marathon, 21.0975 for the half). */
export function officialKm(distance: string): number | null {
  const km = parseFloat(distance);
  if (!Number.isFinite(km) || km <= 0) return null;
  if (Math.abs(km - 42.2) < 0.06) return 42.195;
  if (Math.abs(km - 21.1) < 0.06) return 21.0975;
  return km;
}

export function formatKm(km: number, digits = 2): string {
  return `${km.toFixed(digits).replace(/\.?0+$/, "")} km`;
}

const EARTH_M = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(path: LatLng[]): number {
  let m = 0;
  for (let i = 1; i < path.length; i++) m += haversine(path[i - 1], path[i]);
  return m;
}

export function pointAt(path: LatLng[], metres: number): LatLng {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const d = haversine(path[i - 1], path[i]);
    if (acc + d >= metres) {
      const t = d === 0 ? 0 : (metres - acc) / d;
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t];
    }
    acc += d;
  }
  return path[path.length - 1];
}

/** Km labels along the course: every `stepKm` (5 km for long races, 1 km for short ones). */
export function kmMarkers(path: LatLng[], stepKm?: number): Array<{ km: number; at: LatLng }> {
  const total = pathLength(path) / 1000;
  const step = stepKm ?? (total > 15 ? 5 : total > 6 ? 2 : 1);
  const out: Array<{ km: number; at: LatLng }> = [];
  for (let km = step; km < total - step * 0.3; km += step) out.push({ km, at: pointAt(path, km * 1000) });
  return out;
}

/** Douglas–Peucker (metres), same rule as the API. */
export function simplify(path: LatLng[], toleranceM: number): LatLng[] {
  if (path.length <= 2) return path.slice();
  const refLat = path[0][0];
  const xy = path.map((p) => [rad(p[1]) * EARTH_M * Math.cos(rad(refLat)), rad(p[0]) * EARTH_M]);
  const keep = new Uint8Array(path.length);
  keep[0] = 1;
  keep[path.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, path.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    const [ax, ay] = xy[s];
    const [bx, by] = xy[e];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = xy[i];
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx !== -1 && maxD > toleranceM) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return path.filter((_, i) => keep[i]);
}

/** Shrinks a track to at most `max` vertices (the API stores up to 2,500; requests stay small). */
export function fitForUpload(path: LatLng[], max = 2000): LatLng[] {
  const dedup = path.filter((p, i) => i === 0 || p[0] !== path[i - 1][0] || p[1] !== path[i - 1][1]);
  let tol = 2;
  let out = simplify(dedup, tol);
  while (out.length > max && tol < 200) {
    tol *= 1.6;
    out = simplify(dedup, tol);
  }
  return out.map(([a, b]) => [Math.round(a * 1e6) / 1e6, Math.round(b * 1e6) / 1e6]);
}

export interface ParsedGpx {
  path: LatLng[];
  waypoints: Array<{ name: string; type: RoutePointType; lat: number; lng: number }>;
  name: string | null;
}

/** Guesses a point type from a GPX waypoint's <type>, <sym> or name ("Water 5 km" → WATER). */
function guessType(type: string, name: string): RoutePointType {
  const t = type.trim().toUpperCase();
  if ((ROUTE_POINT_TYPES as readonly string[]).includes(t)) return t as RoutePointType;
  const s = `${type} ${name}`.toLowerCase();
  if (/water|drink|aid|hydrat|refresh/.test(s)) return "WATER";
  if (/medic|first aid|ambulance|doctor|hospital/.test(s)) return "MEDICAL";
  if (/toilet|restroom|wc|loo/.test(s)) return "TOILET";
  if (/cheer|music|band|fan/.test(s)) return "CHEER";
  if (/turn ?around|u-?turn/.test(s)) return "TURNAROUND";
  if (/temple|stupa|monument|ruin|landmark|museum|lake|hill/.test(s)) return "LANDMARK";
  return "INFO";
}

/**
 * Reads a GPX file (browser only: uses DOMParser). Track points first, then route points; waypoints become
 * suggested points of interest. Throws a readable Error when the file has no usable route.
 */
export function parseGpx(text: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("This file is not a valid GPX file.");
  const read = (tag: string): LatLng[] =>
    Array.from(doc.getElementsByTagName(tag))
      .map((el) => [Number(el.getAttribute("lat")), Number(el.getAttribute("lon"))] as LatLng)
      .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180);
  let path = read("trkpt");
  if (path.length < 2) path = read("rtept");
  if (path.length < 2) throw new Error("No route found in this file. Export the course as a GPX track and try again.");
  const text0 = (el: Element, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
  const waypoints = Array.from(doc.getElementsByTagName("wpt"))
    .map((el) => {
      const name = text0(el, "name").slice(0, 80);
      return { name, type: guessType(text0(el, "type") || text0(el, "sym"), name), lat: Number(el.getAttribute("lat")), lng: Number(el.getAttribute("lon")) };
    })
    .filter((w) => w.name && Number.isFinite(w.lat) && Number.isFinite(w.lng));
  const meta = doc.getElementsByTagName("metadata")[0];
  const name = (meta ? text0(meta, "name") : "") || text0(doc.documentElement, "name") || null;
  return { path, waypoints, name };
}

/**
 * Suggested water and medical points: water every `waterKm`, medical every `medicalKm`. On an out-and-back, only
 * along the outward half (each serves runners both ways).
 */
export function suggestedPoints(path: LatLng[], kind: RouteKind | null, waterKm = 2.5, medicalKm = 5): Array<{ type: RoutePointType; name: string; lat: number; lng: number }> {
  const total = pathLength(path);
  const span = kind === "OUT_AND_BACK" ? total / 2 : total;
  const both = kind === "OUT_AND_BACK" ? " (both ways)" : "";
  const out: Array<{ type: RoutePointType; name: string; lat: number; lng: number }> = [];
  for (let m = waterKm * 1000; m < span - 300; m += waterKm * 1000) {
    const [lat, lng] = pointAt(path, m);
    out.push({ type: "WATER", name: `Water station ${(m / 1000).toFixed(1)} km${both}`, lat, lng });
  }
  for (let m = medicalKm * 1000; m < span - 300; m += medicalKm * 1000) {
    const [lat, lng] = pointAt(path, m + 60);
    out.push({ type: "MEDICAL", name: `Medical post ${m / 1000} km${both}`, lat, lng });
  }
  return out;
}

/** A GPX file of the course (for the "Download GPX" button): track plus points as waypoints. */
export function routeToGpx(route: { title: string; path: LatLng[]; points: ApiRoutePoint[] }): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Rajgir Marathon" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${esc(route.title)}</name></metadata>`,
    ...route.points.map((p) => `  <wpt lat="${p.lat}" lon="${p.lng}"><name>${esc(p.name)}</name><type>${p.type}</type></wpt>`),
    `  <trk><name>${esc(route.title)}</name><trkseg>`,
    ...route.path.map(([a, b]) => `    <trkpt lat="${a}" lon="${b}"/>`),
    "  </trkseg></trk>",
    "</gpx>",
    "",
  ].join("\n");
}
