// Mock API for race course maps: the race categories, their routes (built from the sample GPX files in
// backend/prisma/seed-data/race-routes, the same TEST DATA the seed script loads) and the admin route endpoints.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const GPX_DIR = fileURLToPath(new URL("../../../backend/prisma/seed-data/race-routes/", import.meta.url));

export const CATEGORIES = [
  { id: "a0000000-0000-4000-8000-000000000042", distance: "42.2 KM", title: "Full Marathon", fee: 1800, minAge: 18, startTime: "05:00", cutoffMinutes: 360, capacity: 1000, isTimed: true, file: "marathon-42k.gpx", kind: "OUT_AND_BACK" },
  { id: "a0000000-0000-4000-8000-000000000021", distance: "21.1 KM", title: "Half Marathon", fee: 1400, minAge: 18, startTime: "05:30", cutoffMinutes: 210, capacity: 2500, isTimed: true, file: "half-marathon-21k.gpx", kind: "OUT_AND_BACK" },
  // No route: the website must show the fallback image for this one.
  { id: "a0000000-0000-4000-8000-000000000010", distance: "10 KM", title: "10K Timed Run", fee: 900, minAge: 14, startTime: "06:00", cutoffMinutes: 120, capacity: 3000, isTimed: true, file: null, imageUrl: "/images/home/tile-runners.jpg" },
  { id: "a0000000-0000-4000-8000-000000000005", distance: "5 KM", title: "5K Dream Run", fee: 600, minAge: 10, startTime: "06:30", cutoffMinutes: 90, capacity: 3000, isTimed: false, file: "5k-dream-run.gpx", kind: "LOOP" },
  { id: "a0000000-0000-4000-8000-000000000003", distance: "3 KM", title: "3K Heritage Fun Run", fee: 400, minAge: 6, startTime: "07:00", cutoffMinutes: 60, capacity: 2000, isTimed: false, file: "3k-heritage-fun-run.gpx", kind: "OUT_AND_BACK" },
];

const rad = (d) => (d * Math.PI) / 180;
const hav = (a, b) => {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
};
const length = (p) => p.reduce((s, q, i) => (i ? s + hav(p[i - 1], q) : 0), 0);
const along = (p, q) => {
  let best = { m: 0, d: Infinity };
  let acc = 0;
  p.forEach((v, i) => {
    if (i) acc += hav(p[i - 1], v);
    const d = hav(v, q);
    if (d < best.d - 1) best = { m: acc, d };
  });
  return best.m;
};
const at = (p, m) => {
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const d = hav(p[i - 1], p[i]);
    if (acc + d >= m) return p[i];
    acc += d;
  }
  return p[p.length - 1];
};

function routeFromGpx(c) {
  const xml = readFileSync(GPX_DIR + c.file, "utf8");
  const path = [...xml.matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const points = [...xml.matchAll(/<wpt lat="([^"]+)" lon="([^"]+)"><name>([^<]+)<\/name><type>([^<]+)<\/type><\/wpt>/g)]
    .map((m, i) => ({ id: `p${i}`, type: m[4], name: m[3], lat: Number(m[1]), lng: Number(m[2]) }))
    .map((p) => ({ ...p, km: Math.round(along(path, [p.lat, p.lng]) / 10) / 100 }))
    .sort((a, b) => a.km - b.km);
  const total = length(path);
  const fmt = (q) => `${q[0].toFixed(6)},${q[1].toFixed(6)}`;
  const stops = Array.from({ length: 8 }, (_, i) => fmt(at(path, (total * (i + 1)) / 9))).join("|");
  const googleMapsUrl = `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", travelmode: "walking", origin: fmt(path[0]), destination: fmt(path[path.length - 1]), waypoints: stops })}`;
  return { path, points, distanceM: Math.round(total), kind: c.kind, googleMapsUrl };
}

export function routeStore() {
  const routes = new Map();
  for (const c of CATEGORIES) if (c.file) routes.set(c.id, { ...routeFromGpx(c), fileName: `${c.file} (test data)`, updatedAt: "2026-12-29T10:00:00.000Z" });
  return routes;
}

const view = (c, r) => ({
  categoryId: c.id,
  distance: c.distance,
  title: c.title,
  fallbackImageUrl: c.imageUrl ?? null,
  path: r?.path ?? null,
  distanceM: r?.distanceM ?? null,
  kind: r?.kind ?? null,
  points: r?.points ?? [],
  fileName: r?.fileName ?? null,
  updatedAt: r?.updatedAt ?? null,
  googleMapsUrl: r?.googleMapsUrl ?? null,
});

export function publicEvents() {
  return CATEGORIES.map(({ file: _f, kind: _k, ...c }) => ({ ...c, isActive: true, spotsLeft: c.capacity, registrationState: "OPEN", imageUrl: c.imageUrl ?? null }));
}

/** GET /events/routes (public). */
export function routePublicRoutes(store) {
  return ({ req, path, send }) => {
    if (path !== "/events/routes" || req.method !== "GET") return false;
    send(200, CATEGORIES.filter((c) => store.has(c.id)).map((c) => {
      const { fileName: _f, ...v } = view(c, store.get(c.id));
      return v;
    }));
    return true;
  };
}

/** Admin: GET admin/events (with route status) and GET / PUT / DELETE admin/events/:id/route. */
export function routeAdminRoutes(store, log = []) {
  return ({ req, path, body, user, send }) => {
    const m = path.match(/^\/admin\/events(?:\/([0-9a-f-]{36})\/route)?$/);
    if (!m) return false;
    if (user?.role !== "SUPER_ADMIN") {
      send(403, { statusCode: 403, message: "You do not have access to this resource." });
      return true;
    }
    if (!m[1]) {
      if (req.method !== "GET") return false;
      send(200, publicEvents().map((c) => {
        const r = store.get(c.id);
        return { ...c, registrationsCount: 0, hasRoute: !!r, routePointCount: r?.points.length ?? 0, routeDistanceM: r?.distanceM ?? null, routeKind: r?.kind ?? null };
      }));
      return true;
    }
    const c = CATEGORIES.find((x) => x.id === m[1]);
    if (!c) {
      send(404, { statusCode: 404, message: "Race category not found." });
      return true;
    }
    const cur = store.get(c.id);
    if (req.method === "GET") send(200, view(c, cur));
    else if (req.method === "PUT") {
      log.push({ method: "PUT", id: c.id, body });
      if ((body.version ?? null) !== (cur?.updatedAt ?? null)) {
        send(409, { statusCode: 409, message: "Someone else changed this route after you opened it. Reload to see the latest version." });
        return true;
      }
      const path2 = body.path ?? cur?.path;
      if (!path2) {
        send(400, { statusCode: 400, message: "Upload the route (GPX file) before adding points." });
        return true;
      }
      const points = (body.points ?? cur?.points ?? []).map((p, i) => ({ id: p.id ?? `n${Date.now()}${i}`, type: p.type, name: p.name, lat: p.lat, lng: p.lng, km: Math.round(along(path2, [p.lat, p.lng]) / 10) / 100 }));
      const next = { ...(cur ?? {}), path: path2, points, distanceM: Math.round(length(path2)), kind: cur?.kind ?? "POINT_TO_POINT", fileName: body.fileName ?? cur?.fileName ?? null, updatedAt: new Date(Math.max(Date.now(), Date.parse(cur?.updatedAt ?? 0) + 1)).toISOString(), googleMapsUrl: cur?.googleMapsUrl ?? "https://www.google.com/maps/dir/?api=1" };
      store.set(c.id, next);
      send(200, view(c, next));
    } else if (req.method === "DELETE") {
      log.push({ method: "DELETE", id: c.id });
      store.delete(c.id);
      send(200, { success: true });
    } else return false;
    return true;
  };
}
