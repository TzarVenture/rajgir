// End-to-end test of the tourism / hotel portal through the REAL Next.js production server against the mock API:
// public listing (filters, map, hotel page, reviews), guest voucher + receipt + review, partner verification
// documents, location, amenities and review replies, and the organisers' edits, verification and moderation.
//
//   npm run build && node --test tests/e2e/tourism.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";
import { DONE_BOOKING_ID, OPEN_BOOKING_ID, PARTNER_ID, STAY_ID, resetTourism, tourismRoutes, tourismStore } from "./mock-tourism-api.mjs";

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

const partner = new Browser();
const admin = new Browser();
const guest = new Browser();
const ok = (body) => assert.match(body, /"success":true/, body.slice(0, 300));

before(async () => {
  resetTourism();
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  api = await startMockApi({
    publicRoutes: (ctx) => (ctx.path.startsWith("/tourism/") && ctx.req.method === "GET" && /^\/tourism\/(meta|packages|partners)(\/|$)/.test(ctx.path) ? tourismRoutes(ctx) : false),
    routes: async (ctx) => tourismRoutes(ctx) || adminRead(ctx),
  });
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
  await partner.login("hotel@example.com", "correct-horse");
  await admin.login("admin@example.com", "correct-horse");
  await guest.login("runner@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("public tourism pages", () => {
  it("the Plan Your Trip menu serves only the live listings from the backend", async () => {
    const res = await fetch(`${base}/api/tourism/menu`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    const live = tourismStore().packages.filter((p) => p.status === "APPROVED");
    assert.equal(data.total, live.length);
    assert.deepEqual(data.items.map((i) => i.id).sort(), live.map((p) => p.id).sort());
    const stay = data.items.find((i) => i.id === STAY_ID);
    assert.equal(stay.title, "Deluxe AC room");
    assert.ok(stay.partnerName && typeof stay.priceInr === "number" && stay.unitLabel);
    assert.equal(Object.values(data.kindCounts).reduce((a, b) => a + b, 0), data.total);
    for (const key of ["status", "description", "partnerId", "userId"]) assert.ok(!(key in stay), `${key} is not exposed`);
  });

  it("the listing has filters, sorting, a map with attribution and cards with amenities and distance", async () => {
    const { status, html } = await new Browser().visit("/tourism");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Find what suits you/);
    for (const label of ["Max price", "Distance from start", "Available on", "Sort by", "Nearest to start line", "Rooms \\(stays\\)"]) assert.match(t, new RegExp(label));
    assert.match(t, /Deluxe AC room/);
    assert.match(t, /Nalanda heritage walk/);
    assert.match(t, /about \d+(\.\d)? km from start/);
    assert.match(t, /Breakfast/);
    assert.match(html, /tile\.openstreetmap\.org\/1\d\//, "map tiles are drawn");
    assert.match(t, /OpenStreetMap contributors/);
    assert.match(html, /href="\/tourism\/hotel\/11111111-1111-4111-8111-111111111111"/, "map pin links to the hotel page");
    assert.doesNotMatch(t, /Verified business/);
  });

  it("a hotel page groups its room types and offers, with amenities and a map", async () => {
    const { status, html } = await new Browser().visit(`/tourism/hotel/${PARTNER_ID}`);
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Hotel Ratna/);
    assert.match(t, /Room types Stay Deluxe AC room/);
    assert.match(t, /Tours, transfers and more Guided tour Nalanda heritage walk/);
    assert.match(t, /Property amenities/);
    assert.match(t, /Parking/);
    assert.match(t, /Approved partner/);
    assert.match(t, /No reviews yet/);
    assert.equal((await new Browser().visit("/tourism/hotel/not-a-uuid")).status, 404);
  });

  it("a package page shows amenities, reviews and a link to the hotel page", async () => {
    const t = text((await new Browser().visit(`/tourism/${STAY_ID}`)).html);
    assert.match(t, /Amenities/);
    assert.match(t, /AC/);
    assert.match(t, /Guest reviews/);
    assert.match(t, /See all rooms and offers from Hotel Ratna/);
  });
});

describe("guest: voucher, receipt and review", () => {
  it("My trips links the voucher and offers a review after the stay", async () => {
    const t = text((await guest.visit("/trips")).html);
    assert.match(t, /Voucher & receipt/);
    assert.match(t, /How was it\? Rate Deluxe AC room/);
  });

  it("the voucher and payment receipt show everything a hotel or the police ask for", async () => {
    const { status, html } = await guest.visit(`/trips/${DONE_BOOKING_ID}/voucher`);
    assert.equal(status, 200);
    const t = text(html);
    for (const s of ["Booking voucher", "RMT-DONE22", "Neha Runner", "9876543213", "Hotel Ratna", "Kund Market, Rajgir", "Payment receipt", "tour_RMT-DONE22", "pay_TEST123", "UPI", "₹7,000", "Print or save as PDF"]) {
      assert.ok(t.includes(s), `voucher shows ${s}`);
    }
    assert.match(text((await guest.visit(`/trips/${OPEN_BOOKING_ID}/voucher`)).html), /The voucher is not ready yet/);
    assert.equal((await partner.visit(`/trips/${DONE_BOOKING_ID}/voucher`)).status, 404, "someone else's booking is not found");
  });

  it("the guest rates the stay; it shows on the package and hotel pages", async () => {
    ok(await guest.action("/trips", "tourism.ts", "reviewTourismBookingAction", [DONE_BOOKING_ID, 5, "Spotless room and the shuttle was on time."]));
    assert.equal(tourismStore().reviews.length, 1);
    const t = text((await new Browser().visit(`/tourism/${STAY_ID}`)).html);
    assert.match(t, /Spotless room and the shuttle was on time/);
    assert.match(t, /Neha R\./);
    assert.match(text((await new Browser().visit(`/tourism/hotel/${PARTNER_ID}`)).html), /5\.0 1 review/);
    assert.match(text((await guest.visit("/trips")).html), /Your review/);
  });
});

describe("partner: get verified, location, amenities, review replies", () => {
  it("profile settings offer Get verified, location and amenities", async () => {
    const t = text((await partner.visit("/dashboard/tourism/profile")).html);
    assert.match(t, /Get verified for faster approval/);
    assert.match(t, /Not verified yet/);
    assert.match(t, /GST certificate/);
    assert.match(t, /Map location and amenities/);
    assert.match(t, /Race-morning shuttle/);
  });

  it("uploads a document through the same-origin door, then asks to be verified", async () => {
    const form = new FormData();
    form.set("file", new Blob(["%PDF-1.4 gst"], { type: "application/pdf" }), "gst.pdf");
    const blocked = await partner.request("/api/tourism/partner/documents?type=GST", { method: "POST", body: form, headers: { origin: "https://evil.example" } });
    assert.equal(blocked.status, 403);
    const bad = await partner.request("/api/tourism/partner/documents?type=PASSPORT", { method: "POST", body: form, headers: { origin: new URL(base).origin } });
    assert.equal(bad.status, 400);
    const res = await partner.request("/api/tourism/partner/documents?type=GST", { method: "POST", body: form, headers: { origin: new URL(base).origin } });
    assert.equal(res.status, 200);
    assert.equal(tourismStore().documents.length, 1);
    ok(await partner.action("/dashboard/tourism/profile", "tourism.ts", "requestTourismVerificationAction", []));
    assert.match(text((await partner.visit("/dashboard/tourism/profile")).html), /Waiting for the organisers/);
  });

  it("saves a map pin and amenities", async () => {
    ok(await partner.action("/dashboard/tourism/profile", "tourism.ts", "updateTourismPartnerDetailsAction", [{ amenities: ["WIFI", "RACE_SHUTTLE"], latitude: 25.03, longitude: 85.42 }]));
    assert.deepEqual(tourismStore().partner.amenities, ["WIFI", "RACE_SHUTTLE"]);
    const bad = await partner.action("/dashboard/tourism/profile", "tourism.ts", "updateTourismPartnerDetailsAction", [{ latitude: 85.42, longitude: 25.03 }]);
    assert.match(bad, /not near Rajgir/);
  });

  it("sees the review in Guest Reviews and replies publicly", async () => {
    const page = await partner.visit("/dashboard/tourism/reviews");
    assert.equal(page.status, 200);
    assert.match(text(page.html), /Spotless room/);
    assert.match(text((await partner.visit("/dashboard/tourism")).html), /Guest reviews/, "sidebar has Guest reviews");
    const id = tourismStore().reviews[0].id;
    ok(await partner.action("/dashboard/tourism/reviews", "tourism.ts", "addReviewReplyAction", [id, "Thank you, see you next year!"]));
    assert.equal(tourismStore().reviews[0].replies[0].authorRole, "OWNER");
    // The same reply shows on the offer page, the hotel page and the partner's own Reviews page, with the Host badge.
    const offer = text((await new Browser().visit(`/tourism/${STAY_ID}`)).html);
    assert.match(offer, /Thank you, see you next year!/);
    assert.match(offer, /Host/);
    assert.match(text((await new Browser().visit(`/tourism/hotel/${PARTNER_ID}`)).html), /Thank you, see you next year!/);
    assert.match(text((await partner.visit("/dashboard/tourism/reviews")).html), /Thank you, see you next year!/);
  });
});

describe("organisers: verification, edits, search/CSV, moderation", () => {
  it("each tourism job has its own sidebar page; packages have search, date filters and CSV export", async () => {
    const { status, html } = await admin.visit("/admin/tourism");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Tourism Packages/);
    assert.match(t, /Export CSV/);
    assert.match(t, /Available from/);
    assert.match(html, /placeholder="Title, partner, contact…"/);
    assert.doesNotMatch(html, /role="tablist"/, "no tabs: one page per job");
    assert.doesNotMatch(html, /placeholder="Reference, guest, phone, partner, payment ID…"/, "bookings are only in the Bookings section");
    for (const href of ["/admin/tourism", "/admin/bookings", "/admin/tourism/verification", "/admin/tourism/reviews", "/admin/tourism/partners"]) {
      assert.match(html, new RegExp(`href="${href}"`), `sidebar links ${href}`);
    }
    const v = text((await admin.visit("/admin/tourism/verification")).html);
    assert.match(v, /GST certificate/);
    assert.match(v, /Check requested/);
    assert.equal((await admin.visit("/admin/tourism/reviews")).status, 200);
    assert.match(text((await admin.visit("/admin/tourism/partners")).html), /Partner Applications/);
  });

  it("old tab links land on the new pages", async () => {
    const v = await admin.visit("/admin/tourism?tab=verification");
    assert.equal(v.chain.at(-1), "/admin/tourism/verification");
    const b = await admin.visit("/admin/tourism?tab=bookings");
    assert.equal(b.chain.at(-1), "/admin/bookings");
  });

  it("opens the private document through the staff-only proxy, sandboxed", async () => {
    const doc = tourismStore().documents[0];
    const res = await admin.request(`/api/admin/tourism/partners/${PARTNER_ID}/documents/${doc.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/pdf");
    assert.match(res.headers.get("content-security-policy") ?? "", /sandbox/);
    assert.match(await res.text(), /^%PDF/);
    const anon = await new Browser().request(`/api/admin/tourism/partners/${PARTNER_ID}/documents/${doc.id}`);
    assert.equal(anon.status, 401);
  });

  it("verifies the partner; guests see the Verified badge", async () => {
    ok(await admin.action("/admin/tourism", "tourism.ts", "adminVerifyTourismPartnerAction", [PARTNER_ID, true, "GST checked"]));
    assert.match(text((await new Browser().visit(`/tourism/hotel/${PARTNER_ID}`)).html), /Verified business/);
    assert.match(text((await partner.visit("/dashboard/tourism/profile")).html), /Verified on/);
  });

  it("corrects a package price and a booking, with a reason", async () => {
    ok(await admin.action("/admin/tourism", "tourism.ts", "adminUpdateTourismPackageAction", [STAY_ID, { priceInr: 3200, reason: "Agreed rate card" }]));
    assert.match(text((await new Browser().visit("/tourism")).html), /₹3,200/);
    ok(await admin.action("/admin/tourism", "tourism.ts", "adminEditTourismBookingAction", [OPEN_BOOKING_ID, { unitPriceInr: 3000, reason: "Matched new rate" }]));
    assert.equal(tourismStore().bookings.find((b) => b.id === OPEN_BOOKING_ID).totalInr, 6000);
    const refused = await admin.action("/admin/tourism", "tourism.ts", "adminEditTourismBookingAction", [DONE_BOOKING_ID, { unitPriceInr: 1, reason: "Try a paid one" }]);
    assert.match(refused, /cannot change/);
    const log = tourismStore().log;
    assert.ok(log.some((l) => l.op === "admin-edit-package" && l.reason === "Agreed rate card"));
  });

  it("a save from an out-of-date screen is refused with a clear message", async () => {
    const stale = await admin.action("/admin/tourism", "tourism.ts", "adminUpdateTourismPackageAction", [
      STAY_ID,
      { priceInr: 3300, reason: "Old screen", version: "2000-01-01T00:00:00.000Z" },
    ]);
    assert.match(stale, /changed by someone else/);
    assert.notEqual(tourismStore().packages.find((p) => p.id === STAY_ID).priceInr, 3300);
  });

  it("hides a review; it leaves the public pages", async () => {
    const id = tourismStore().reviews[0].id;
    ok(await admin.action("/admin/tourism", "tourism.ts", "adminSetTourismReviewHiddenAction", [id, true, "Test moderation"]));
    assert.doesNotMatch(text((await new Browser().visit(`/tourism/${STAY_ID}`)).html), /Spotless room/);
    assert.match(text((await guest.visit("/trips")).html), /Removed by the organisers/);
  });
});
