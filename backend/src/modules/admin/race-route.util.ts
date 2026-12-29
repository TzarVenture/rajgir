/**
 * Race course maths: lengths, simplification, course type, km positions of points and the Google Maps link.
 * Pure functions (no I/O) so the service, the seed script and the tests share them.
 */

export type LatLng = [number, number];

export const ROUTE_POINT_TYPES = ['WATER', 'MEDICAL', 'TOILET', 'CHEER', 'LANDMARK', 'TURNAROUND', 'INFO', 'OTHER'] as const;
export type RoutePointType = (typeof ROUTE_POINT_TYPES)[number];

export const ROUTE_KINDS = ['LOOP', 'OUT_AND_BACK', 'POINT_TO_POINT'] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];

export interface RoutePoint {
  id: string;
  type: RoutePointType;
  name: string;
  lat: number;
  lng: number;
  /** Distance along the course in km (first time the course passes the point). */
  km: number;
}

/** Most vertices a stored route keeps (after simplification). */
export const MAX_ROUTE_VERTICES = 2500;
/** Most points of interest per route. */
export const MAX_ROUTE_POINTS = 80;
/** A route shorter than this is not a race course (a mis-uploaded file). */
export const MIN_ROUTE_METRES = 500;
/** A route longer than this is not one of our races. */
export const MAX_ROUTE_METRES = 120_000;
/** Start and finish within this distance count as the same place. */
const SAME_PLACE_M = 300;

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

/** Cumulative distance (m) at every vertex. */
export function cumulative(path: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + haversine(path[i - 1], path[i]));
  return out;
}

/** Local flat projection (metres) around a reference latitude: good enough for a city-sized course. */
function toXY(p: LatLng, refLat: number): [number, number] {
  return [rad(p[1]) * EARTH_M * Math.cos(rad(refLat)), rad(p[0]) * EARTH_M];
}

function segDistance(p: [number, number], a: [number, number], b: [number, number]): { d: number; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return { d: Math.sqrt(x * x + y * y), t };
}

/** Douglas–Peucker with a tolerance in metres (iterative, so long tracks don't overflow the stack). */
export function simplify(path: LatLng[], toleranceM: number): LatLng[] {
  if (path.length <= 2) return path.slice();
  const refLat = path[0][0];
  const xy = path.map((p) => toXY(p, refLat));
  const keep = new Uint8Array(path.length);
  keep[0] = 1;
  keep[path.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, path.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const { d } = segDistance(xy[i], xy[s], xy[e]);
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

/** Simplifies until the route fits MAX_ROUTE_VERTICES, keeping it within a few metres of the original. */
export function fitRoute(path: LatLng[], maxVertices = MAX_ROUTE_VERTICES): LatLng[] {
  // Drop exact repeats first (GPS watches log many while standing still).
  const dedup = path.filter((p, i) => i === 0 || p[0] !== path[i - 1][0] || p[1] !== path[i - 1][1]);
  let tol = 2;
  let out = simplify(dedup, tol);
  while (out.length > maxVertices && tol < 200) {
    tol *= 1.6;
    out = simplify(dedup, tol);
  }
  return out.map(([a, b]) => [round6(a), round6(b)]);
}

export const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Where along the course (metres) a point lies: the nearest spot on the path, first pass. */
export function metresAlong(path: LatLng[], point: LatLng): { metres: number; offsetM: number } {
  const refLat = path[0][0];
  const p = toXY(point, refLat);
  const cum = cumulative(path);
  let best = { metres: 0, offsetM: Infinity };
  let prev = toXY(path[0], refLat);
  for (let i = 1; i < path.length; i++) {
    const cur = toXY(path[i], refLat);
    const { d, t } = segDistance(p, prev, cur);
    // Strictly better only, so on an out-and-back the outward pass wins.
    if (d < best.offsetM - 1) best = { metres: cum[i - 1] + t * (cum[i] - cum[i - 1]), offsetM: d };
    prev = cur;
  }
  return best;
}

/** The position at a distance (metres) along the course. */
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

/**
 * Loop, out-and-back or point to point. Start and finish in the same place make it a loop, unless the second half
 * runs back over the first (most of its samples lie on the outward half), which makes it an out-and-back.
 */
export function courseKind(path: LatLng[]): RouteKind {
  if (path.length < 2) return 'POINT_TO_POINT';
  if (haversine(path[0], path[path.length - 1]) > SAME_PLACE_M) return 'POINT_TO_POINT';
  const total = pathLength(path);
  const half = total / 2;
  const cum = cumulative(path);
  const cut = cum.findIndex((m) => m >= half);
  const outward = path.slice(0, Math.max(2, cut + 1));
  let onOutward = 0;
  const samples = 40;
  for (let i = 1; i < samples; i++) {
    const q = pointAt(path, half + (half * i) / samples);
    if (metresAlong(outward, q).offsetM <= 60) onOutward++;
  }
  return onOutward / (samples - 1) >= 0.8 ? 'OUT_AND_BACK' : 'LOOP';
}

/**
 * Google Maps directions link for the course. Google takes at most 9 stops in a link and picks its own roads between
 * them, so this is an approximation of the course (the website says so): start, finish and up to 8 stops spread
 * evenly along the route.
 */
export function googleMapsUrl(path: LatLng[], stops = 8): string {
  const fmt = (p: LatLng) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const total = pathLength(path);
  const waypoints: string[] = [];
  for (let i = 1; i <= stops; i++) waypoints.push(fmt(pointAt(path, (total * i) / (stops + 1))));
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'walking',
    origin: fmt(path[0]),
    destination: fmt(path[path.length - 1]),
    waypoints: waypoints.join('|'),
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function isLatLng(v: unknown): v is LatLng {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Math.abs(v[0]) <= 90 &&
    Math.abs(v[1]) <= 180
  );
}

/** A stored path read back from the database (Json): only well-formed vertices. */
export function readPath(json: unknown): LatLng[] | null {
  if (!Array.isArray(json)) return null;
  const out = json.filter(isLatLng).map((p) => [p[0], p[1]] as LatLng);
  return out.length >= 2 ? out : null;
}

/** Stored points read back from the database (Json). */
export function readPoints(json: unknown): RoutePoint[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter(
      (p): p is RoutePoint =>
        !!p &&
        typeof p === 'object' &&
        typeof (p as RoutePoint).id === 'string' &&
        (ROUTE_POINT_TYPES as readonly string[]).includes((p as RoutePoint).type) &&
        typeof (p as RoutePoint).name === 'string' &&
        isLatLng([(p as RoutePoint).lat, (p as RoutePoint).lng]),
    )
    .map((p) => ({ id: p.id, type: p.type, name: p.name, lat: p.lat, lng: p.lng, km: typeof p.km === 'number' ? p.km : 0 }));
}
