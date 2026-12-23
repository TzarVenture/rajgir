// End-to-end test of the admin console through the REAL Next.js production server against the mock API.
//
//   npm run build && npm run test:e2e
//
// Covers: staff-only access, every navigation entry rendering inside the console shell, each page
// loading only the data it needs, load failures being reported (not shown as empty lists), and the
// specific duplicate/broken sections that were cleaned up.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";

const FRONTEND_DIR = fileURLToPath(new URL("../..", import.meta.url));
const control = { failing: new Set(), reads: [], urls: [] };
const fixtures = adminFixtures();

/** Public race categories as staff configured them (no 42.2 KM; an admin-created 35 KM; a full 5 KM). */
const EVENTS = [
  { id: "c-35", distance: "35 KM", title: "Happy Marathon", fee: 800, minAge: 18, startTime: "05:30", cutoffMinutes: 300, capacity: 1000, isTimed: true, isActive: true, spotsLeft: 1000 },
  { id: "c-10", distance: "10 KM", title: "10K Timed Run", fee: 900, minAge: 14, startTime: "06:00", cutoffMinutes: 120, capacity: 3000, isTimed: true, isActive: true, spotsLeft: 12 },
  { id: "c-5", distance: "5 KM", title: "5K Dream Run", fee: 600, minAge: 10, startTime: "06:30", cutoffMinutes: 90, capacity: 10, isTimed: false, isActive: true, spotsLeft: 0 },
];
let api;
let next;
let base;
let staff;

const NAV = [
  "dashboard", "approvals", "todays-registrations", "revenue", "check-ins", "live-race", "analytics",
  "events", "registrations", "volunteers", "media",
  "payments", "sponsors", "vendors", "expo-stalls", "stall-payments", "hotels", "tourism", "schools", "corporates", "influencers",
  "cms", "notifications", "support", "reports", "communities",
  "users", "roles", "permissions", "audit-logs", "settings",
];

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
/** Visible text of the main content (scripts removed, tags stripped). */
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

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
    const res = await this.request("/login", { method: "POST", body: data, headers: { origin: new URL(base).origin } });
    assert.ok(this.jar.has("rajgir_session"), `signed in as ${identifier}`);
    return res;
  }
}

before(async () => {
  api = await startMockApi({ routes: adminRoutes(fixtures, control), events: EVENTS });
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
  staff = new Browser();
  await staff.login("staff@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

beforeEach(() => {
  control.failing.clear();
  control.reads.length = 0;
  control.urls.length = 0;
});

describe("access", () => {
  it("anonymous visitors are sent to /login with the admin page as return path", async () => {
    const { chain } = await new Browser().visit("/admin/payments");
    assert.equal(chain[1], "/login?redirect=%2Fadmin%2Fpayments");
  });

  it("non-staff accounts never see the console", async () => {
    const sponsor = new Browser();
    await sponsor.login("sponsor@example.com", "correct-horse");
    const { chain, html } = await sponsor.visit("/admin/dashboard");
    assert.ok(!chain.at(-1).startsWith("/admin"), `ended at ${chain.at(-1)}`);
    assert.doesNotMatch(text(html), /Needs attention/);
  });

  it("/admin opens the dashboard", async () => {
    const { chain, status, html } = await staff.visit("/admin");
    assert.equal(status, 200);
    assert.equal(chain.at(-1), "/admin/dashboard");
    assert.match(text(html), /Runners yet to choose a race 4/, "runners who chose their race later are flagged for a reminder");
  });

  it("unknown or nested admin paths are 404, not a blank console", async () => {
    assert.equal((await staff.visit("/admin/not-a-section")).status, 404);
    assert.equal((await staff.visit("/admin/payments/extra")).status, 404);
  });
});

/**
 * What the page itself read. The console shell adds one cheap read on a full page load: the open-appeal counts
 * for the sidebar badges (/admin/appeals/summary). It is not part of any page's own data budget.
 */
const SHELL_READS = new Set(["/admin/appeals/summary"]);
const pageReads = () => [...new Set(control.reads)].filter((p) => !SHELL_READS.has(p));

describe("every navigation entry", () => {
  for (const slug of NAV) {
    it(`/admin/${slug} renders inside the console with its own data only`, async () => {
      const { status, html } = await staff.visit(`/admin/${slug}`);
      assert.equal(status, 200);
      const body = text(html);
      assert.match(html, /<h1[^>]*>[^<]+<\/h1>/, "has a page heading");
      assert.match(body, /Log out/, "rendered inside the console shell");
      assert.doesNotMatch(body, /could not be loaded/i, "no load failure");
      // Previously every page fetched all 17 admin endpoints. Approvals combines five review queues.
      assert.ok(pageReads().length <= (slug === "approvals" ? 5 : 2), `/admin/${slug} read ${pageReads().join(", ")}`);
    });
  }
});

describe("data loading", () => {
  it("payments reads only the payments ledger", async () => {
    await staff.visit("/admin/payments");
    assert.deepEqual(pageReads(), ["/admin/payments"]);
  });

  it("a capped registrations list says so instead of looking complete", async () => {
    fixtures.runnersTotal = 1200;
    try {
      assert.match(text((await staff.visit("/admin/registrations")).html), /Showing the latest 2 of 1200 registrations/);
    } finally {
      delete fixtures.runnersTotal;
    }
    assert.doesNotMatch(text((await staff.visit("/admin/registrations")).html), /Showing the latest/);
  });

  it("a failed load is reported instead of showing an empty list", async () => {
    control.failing.add("/admin/payments");
    const { status, html } = await staff.visit("/admin/payments");
    assert.equal(status, 200);
    assert.match(text(html), /Could not load payments/);
  });
});

describe("revenue and analytics", () => {
  it("revenue reads only the server-side aggregates (no capped registration list)", async () => {
    const { status, html } = await staff.visit("/admin/revenue");
    assert.equal(status, 200);
    assert.deepEqual(pageReads(), ["/admin/payments/analytics"]);
    const body = text(html);
    assert.match(body, /Captured revenue ₹12,800/);
    assert.match(body, /\+\s*100\s*% vs previous 365 days/, "change against the previous period");
    assert.match(body, /Organiser net revenue ₹8,260/);
    assert.match(body, /Excludes GST ₹1,540 and ₹3,000 tourism held for partners/);
    assert.match(body, /Refunded ₹1,400/);
    assert.match(body, /9\.9% of collected/);
    assert.match(body, /Last 12 months \(23 Dec 2025 – 22 Dec 2026\)/);
    assert.match(body, /10K Timed Run/, "exact registration revenue by category");
    assert.match(body, /Expo stalls/);
    assert.doesNotMatch(body, /Showing calculations for the latest/);
  });

  it("analytics shows the payment distribution next to the registration mix", async () => {
    const body = text((await staff.visit("/admin/analytics")).html);
    assert.deepEqual(pageReads().sort(), ["/admin/overview", "/admin/payments/analytics"]);
    assert.match(body, /Median ₹900/);
    assert.match(body, /Most common \(mode\) ₹900/);
    assert.match(body, /5 payments of this amount/);
    assert.match(body, /Standard deviation ₹1,301/);
    assert.match(body, /Registrations by race category/);
    assert.doesNotMatch(body, /Kit collection/, "kit progress lives on the dashboard only");
  });

  it("the date range in the page URL reaches the API, and broken ranges fall back to the default", async () => {
    await staff.visit("/admin/revenue?range=30d");
    assert.ok(control.urls.some((u) => u.endsWith("/admin/payments/analytics?range=30d")), control.urls.join(", "));
    control.urls.length = 0;
    await staff.visit("/admin/revenue?from=2026-11-01&to=2026-11-30");
    assert.ok(control.urls.some((u) => u.endsWith("/admin/payments/analytics?from=2026-11-01&to=2026-11-30")), control.urls.join(", "));
    control.urls.length = 0;
    const { status } = await staff.visit("/admin/revenue?range=forever&from=yesterday");
    assert.equal(status, 200);
    assert.ok(control.urls.some((u) => u.endsWith("/admin/payments/analytics")), control.urls.join(", "));
  });

  it("a failed analytics load is reported, not shown as zero revenue", async () => {
    control.failing.add("/admin/payments/analytics");
    const body = text((await staff.visit("/admin/revenue")).html);
    assert.match(body, /Could not load revenue analytics/);
    assert.doesNotMatch(body, /Captured revenue ₹0/);
  });

  it("the payments ledger links to revenue", async () => {
    assert.match((await staff.visit("/admin/payments")).html, /href="\/admin\/revenue"/);
  });
});

describe("appeals", () => {
  it("the overview counts every queue and lists every open item across them", async () => {
    const { status, html } = await staff.visit("/admin/appeals");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Log out/);
    for (const label of ["Profile approvals", "Runner limit \\(50\\+\\)", "Community limit \\(5\\+\\)", "Member limit \\(100\\+\\)", "Late entry"]) assert.match(body, new RegExp(label));
    assert.match(body, /Waiting for a decision \(\s*5\s*\)/);
    assert.match(body, /Gaya Road Runners/, "community-limit appeal");
    assert.match(body, /Patna Striders Club/, "runner-limit appeal");
    assert.match(body, /Bihar Steel Ltd/, "company profile waiting for approval");
    assert.doesNotMatch(body, /Could not load/);
  });

  it("each queue has its own page with the numbers asked for", async () => {
    const body = text((await staff.visit("/admin/appeals/community-limit")).html);
    assert.match(body, /Community limit \(5\+\)/);
    assert.match(body, /Gaya Road Runners/);
    assert.match(body, /One community per training squad/);
    assert.match(body, /5\s*8\s*communities/);
    assert.match(body, /Using 5 of 5/);
    assert.doesNotMatch(body, /Patna Striders Club/, "other queues stay out");
    assert.equal((await staff.visit("/admin/appeals/not-a-queue")).status, 404);
  });

  it("the sidebar has an Appeals section", async () => {
    const body = text((await staff.visit("/admin/appeals/profiles")).html);
    for (const label of ["All Appeals", "Profile Approvals", "Runner Limit (50+)", "Community Limit (5+)", "Member Limit (100+)"]) assert.ok(body.includes(label), label);
  });
});

describe("cleaned-up sections", () => {
  it("approvals is part of the console and lists team quota appeals", async () => {
    const body = text((await staff.visit("/admin/approvals")).html);
    assert.match(body, /Patna Striders Club/, "team appeal visible (was unreachable from the console)");
    assert.match(body, /Bihar Steel Ltd/);
    assert.match(body, /Log out/);
  });

  it("schools shows school applications and school appeals, without an empty duplicate block", async () => {
    const body = text((await staff.visit("/admin/schools")).html);
    assert.match(body, /Nalanda Public School/);
    assert.doesNotMatch(body, /No applications found in database/);
    assert.doesNotMatch(body, /Patna Striders Club/, "team appeals do not leak into schools");
  });

  it("hotels and tourism are different lists", async () => {
    const hotels = text((await staff.visit("/admin/hotels")).html);
    const tourism = text((await staff.visit("/admin/tourism/partners")).html);
    assert.match(hotels, /Rajgir Residency/);
    assert.doesNotMatch(hotels, /Gaya Cabs/);
    assert.match(tourism, /Gaya Cabs/);
    assert.doesNotMatch(tourism, /Rajgir Residency/);
  });

  it("live race shows incidents and volunteers shows volunteers (no longer the same page)", async () => {
    const live = text((await staff.visit("/admin/live-race")).html);
    const vols = text((await staff.visit("/admin/volunteers")).html);
    assert.match(live, /Runner collapsed/);
    assert.doesNotMatch(live, /Vikas Helper.*Water Stations/);
    assert.match(vols, /Vikas Helper/);
    assert.doesNotMatch(vols, /Runner collapsed/);
  });

  it("today's registrations lists only today's runners; check-ins starts on pending kits", async () => {
    const todays = text((await staff.visit("/admin/todays-registrations")).html);
    assert.match(todays, /Meera Runner/);
    assert.doesNotMatch(todays, /Arjun Runner/);
    const checkins = text((await staff.visit("/admin/check-ins")).html);
    assert.match(checkins, /Meera Runner/);
    assert.doesNotMatch(checkins, /Arjun Runner/, "collected kit hidden by the default 'Kit pending' filter");
  });

  it("users cannot suspend themselves", async () => {
    const html = (await staff.visit("/admin/users")).html;
    const ownRow = html.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*\(you\)(?:(?!<\/tr>)[\s\S])*<\/tr>/);
    assert.ok(ownRow, "own row marked (you)");
    assert.doesNotMatch(ownRow[0], />Suspend</);
  });

  it("pages that are records only say so; broadcasts are listed for sending", async () => {
    assert.match(text((await staff.visit("/admin/notifications")).html), /Broadcast Campaigns \( ?1 ?\)/);
    assert.match(text((await staff.visit("/admin/permissions")).html), /not enforced yet/);
  });
});

describe("race categories come from the database", () => {
  it("the home page shows exactly the configured races, fees and age limits", async () => {
    const { status, html } = await new Browser().visit("/");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Three races, one weekend/);
    assert.match(body, /Happy Marathon/);
    assert.match(body, /₹900/, "opens on the first race with places (10 KM), with its database fee");
    assert.match(body, /Run from 5K to 35K/);
    assert.match(body, /Registrations open[\s\S]*?35K 10K 5K/, "the hero lists the configured races, longest first");
    assert.ok(body.includes("Minimum ages on race day are 35K: 18+, 10K: 14+, 5K: 10+"), "age limits from the database");
    for (const stale of ["42.2", "Full Heritage Marathon", "₹1,999", "3K to"]) {
      assert.ok(!body.includes(stale), `no hard-coded race data: found "${stale}"`);
    }
  });

  it("the races page lists them with places left and sold-out state", async () => {
    const body = text((await staff.visit("/races")).html);
    assert.match(body, /35 KM/);
    assert.match(body, /Happy Marathon/);
    assert.match(body, /Sold out/);
    assert.ok(!body.includes("42.2 KM"), "no hard-coded categories");
  });
});
