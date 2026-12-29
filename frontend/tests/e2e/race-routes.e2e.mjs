// End-to-end test of race course maps through the REAL Next.js production server against the mock API: the home page
// Route Map (tabs, map data, official vs mapped distance, course type, points, Google Maps link), the category card
// showing the course instead of the image, the fallback image for a race without a route, and the admin route editor
// (status column, load / save / version check / remove) with the website following each change.
//
//   npm run build && node --test tests/e2e/race-routes.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";
import { CATEGORIES, publicEvents, routeAdminRoutes, routePublicRoutes, routeStore } from "./mock-route-api.mjs";

const FRONTEND_DIR = fileURLToPath(new URL("../..", import.meta.url));
let api;
let next;
let base;

function freePort() {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitFor(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Next.js did not start at ${url}`);
}

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decode(m[1]) : undefined;
};
/** The page data sent to the browser (React flight payload), where tab contents that are not shown yet live. */
const flight = (html) => html.replace(/\\"/g, '"');
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

function actionId(file, exportedName) {
  const manifest = JSON.parse(readFileSync(new URL("../../.next/server/server-reference-manifest.json", import.meta.url), "utf8"));
  const found = Object.entries(manifest.node).find(([, v]) => v.exportedName === exportedName && String(v.filename).replace(/\\/g, "/").endsWith(`app/actions/${file}`));
  assert.ok(found, `server action ${exportedName} found in the build`);
  return found[0];
}

class Browser {
  constructor() {
    this.jar = new Map();
  }
  absorb(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const expired = attrs.some((a) => /^max-age=0$/i.test(a) || (/^expires=/i.test(a) && new Date(a.slice(8)) < new Date()));
      if (expired || value === "") this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
  async request(path, { method = "GET", body, headers = {} } = {}) {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(new URL(path, base), { method, body, redirect: "manual", headers: { ...(cookie ? { cookie } : {}), ...headers } });
    this.absorb(res);
    return res;
  }
  async visit(path, max = 10) {
    const chain = [path];
    let res = await this.request(path);
    for (let i = 0; i < max && res.status >= 300 && res.status < 400; i++) {
      const location = new URL(res.headers.get("location"), base);
      chain.push(location.pathname + location.search);
      res = await this.request(location.pathname + location.search);
    }
    return { status: res.status, html: await res.text(), chain };
  }
  async login(identifier, password) {
    const { html } = await this.visit("/login");
    const form = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].find((m) => m[0].includes('name="identifier"'));
    assert.ok(form, "login form found");
    const data = new FormData();
    for (const [tag] of form[0].matchAll(/<input\b[^>]*>/g)) {
      const name = attr(tag, "name");
      if (name && attr(tag, "type") === "hidden") data.append(name, attr(tag, "value") ?? "");
    }
    data.set("identifier", identifier);
    data.set("password", password);
    await this.request("/login", { method: "POST", body: data, headers: { origin: new URL(base).origin } });
    assert.ok(this.jar.has("rajgir_session"), `signed in as ${identifier}`);
  }
  /** Calls a server action the way the browser does; returns the response text. */
  async action(pagePath, file, exportedName, args) {
    const res = await this.request(pagePath, {
      method: "POST",
      body: JSON.stringify(args),
      headers: { "next-action": actionId(file, exportedName), "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: new URL(base).origin },
    });
    assert.equal(res.status, 200, `${exportedName} answered ${res.status}`);
    return res.text();
  }
}

const admin = new Browser();
const runner = new Browser();
const guest = new Browser();
let store;
const ok = (out) => /"success":true/.test(out);
const errorOf = (out) => out.match(/"error":"([^"]*)"/)?.[1];
const [MARATHON, , TEN_K, FIVE_K, THREE_K] = CATEGORIES;

before(async () => {
  store = routeStore();
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  const adminRouteApi = routeAdminRoutes(store);
  api = await startMockApi({ events: publicEvents(), publicRoutes: routePublicRoutes(store), routes: async (ctx) => adminRouteApi(ctx) || adminRead(ctx) });
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COMING_SOON: "false",
      API_URL: `http://127.0.0.1:${api.port}/api/v1`,
      NEXT_PUBLIC_API_URL: `http://127.0.0.1:${api.port}/api/v1`,
      INTERNAL_API_SECRET: "e2e-internal-secret",
      HOSTNAME: "127.0.0.1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  next.stdout.on("data", () => {});
  next.stderr.on("data", (d) => process.env.E2E_VERBOSE && process.stderr.write(d));
  await waitFor(`${base}/login`);
  await admin.login("admin@example.com", "correct-horse");
  await runner.login("runner@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("race course maps on the website and in the admin console", () => {
  it("the home page shows the Route Map with every race, the marathon course and its details", async () => {
    const { status, html } = await guest.visit("/");
    assert.equal(status, 200);
    assert.match(html, /id="route-map"/);
    const t = text(html);
    assert.match(t, /Route Map/);
    for (const label of ["42.195K", "21.097K", "10K", "5K", "3K"]) assert.ok(t.includes(label), `tab ${label}`);
    assert.match(t, /Official distance 42\.195 km/);
    assert.match(t, /Mapped distance 42\.2 km/);
    assert.match(t, /Course Out and back/);
    assert.match(t, /Water stations 8/);
    assert.match(t, /Medical posts 5/);
    assert.match(t, /Landmarks 1/);
    assert.match(t, /approximate route/);
    const link = html.match(/href="(https:\/\/www\.google\.com\/maps\/dir\/[^"]+)"/);
    assert.ok(link, "Google Maps link");
    const u = new URL(decode(link[1]));
    assert.equal(u.searchParams.get("travelmode"), "walking");
    assert.equal(u.searchParams.get("waypoints").split("|").length, 8);
    // The full course (every map point) is sent to the browser for the interactive map.
    const f = flight(html);
    assert.ok(f.includes(`"categoryId":"${MARATHON.id}"`));
    assert.ok(!f.includes(`"categoryId":"${TEN_K.id}"`), "the 10K has no route");
  });

  it("the race card shows the course instead of the photo; a race without a route keeps its fallback image", async () => {
    const { html } = await guest.visit("/");
    // The card opens on the shortest race (3K), which has a route.
    assert.match(html, /aria-label="Course of the 3K Heritage Fun Run \(3 KM\)"/);
    assert.match(html, /href="#route-map"/);
    // The 10K's fallback image is in the page data for when its card is shown.
    assert.ok(flight(html).includes("/images/home/tile-runners.jpg"));
  });

  it("staff see which races have a route; only staff can open the route editor", async () => {
    const t = text((await admin.visit("/admin/events")).html);
    assert.match(t, /Route map/);
    assert.equal((t.match(/\bLive \d+\.\d{2} km/g) ?? []).length, 4);
    assert.match(t, /Missing Fallback image shown/);
    const out = await runner.action("/", "raceRoutes.ts", "loadRaceRouteAction", [MARATHON.id]);
    assert.ok(!ok(out));
  });

  it("staff upload a route for the 10K, the website shows it, and a stale save is refused", async () => {
    const empty = await admin.action("/admin/events", "raceRoutes.ts", "loadRaceRouteAction", [TEN_K.id]);
    assert.ok(ok(empty));
    assert.match(empty, /"path":null/);

    const noRoute = await admin.action("/admin/events", "raceRoutes.ts", "saveRaceRouteAction", [TEN_K.id, { points: [], version: null }]);
    assert.match(errorOf(noRoute) ?? "", /Upload the route/);

    const path = store.get(FIVE_K.id).path;
    const saved = await admin.action("/admin/events", "raceRoutes.ts", "saveRaceRouteAction", [
      TEN_K.id,
      { path, fileName: "10k.gpx", points: [{ type: "WATER", name: "Water 2 km", lat: path[30][0], lng: path[30][1] }], version: null },
    ]);
    assert.ok(ok(saved), errorOf(saved));
    assert.ok(flight(await guest.visit("/").then((r) => r.html)).includes(`"categoryId":"${TEN_K.id}"`), "the 10K route is on the website at once");

    const stale = await admin.action("/admin/events", "raceRoutes.ts", "saveRaceRouteAction", [TEN_K.id, { points: [], version: null }]);
    assert.match(errorOf(stale) ?? "", /changed this route/);
  });

  it("staff remove a route and the race falls back to its image", async () => {
    const out = await admin.action("/admin/events", "raceRoutes.ts", "deleteRaceRouteAction", [THREE_K.id]);
    assert.ok(ok(out));
    const { html } = await guest.visit("/");
    assert.ok(!flight(html).includes(`"categoryId":"${THREE_K.id}"`));
    assert.doesNotMatch(html, /aria-label="Course of the 3K Heritage Fun Run/);
    const t = text((await admin.visit("/admin/events")).html);
    assert.equal((t.match(/\bLive \d+\.\d{2} km/g) ?? []).length, 4, "10K added, 3K removed");
  });
});
