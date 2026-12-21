// End-to-end test of the admin Appeals section through the REAL Next.js production server against the mock API:
// the sidebar group with live counts, every item labelled with the portal and screen it came from, the volunteer
// re-appeal and sponsor offer queues, decisions (with notes, and "in discussion" for sponsors), and the
// Volunteers page showing re-appeals and rejecting with a reason.
//
//   npm run build && node --test tests/e2e/appeals.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";

const FRONTEND_DIR = fileURLToPath(new URL("../..", import.meta.url));
const VOLUNTEER_ID = "22222222-2222-4222-8222-222222222222";
const OFFER_ID = "33333333-3333-4333-8333-333333333333";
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
/** The sidebar link for an admin path: its aria-label ("Label (N waiting)" when something waits). */
const navLabel = (html, href) => {
  const tag = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, "href") === href && attr(t, "aria-label"));
  return tag ? attr(tag, "aria-label") : undefined;
};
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
    let res = await this.request(path);
    for (let i = 0; i < max && res.status >= 300 && res.status < 400; i++) {
      const location = new URL(res.headers.get("location"), base);
      res = await this.request(location.pathname + location.search);
    }
    return { status: res.status, html: await res.text() };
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

// ---- Mock data for the two new queues (the other queues come from the shared admin fixtures) ----
const days = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
const store = {
  volunteer: {
    id: VOLUNTEER_ID,
    userId: "u-vol",
    fullName: "Ravi Kumar",
    email: "ravi.vol@example.com",
    phone: "9876500001",
    rolePreference: "Water station",
    status: "pending",
    reappealCount: 2,
    reappealReason: "I can now attend both race days.",
    reappealedAt: days(5),
    rejectedAt: days(7),
    rejectionNote: "Water station roles were full.",
    firstSubmittedAt: days(30),
  },
  offer: {
    id: OFFER_ID,
    sponsorId: "sp-1",
    title: "Hydration partner",
    offerCategory: "Beverage",
    description: "Electrolyte drinks at every water station.",
    estimatedValue: "5 lakh",
    status: "PENDING",
    adminNote: null,
    reviewedAt: null,
    createdAt: days(1),
    updatedAt: days(1),
    brandName: "FizzCo",
    tierInterest: "Gold",
    contact: { fullName: "Meera Shah", email: "meera@fizz.example", phone: null },
  },
  reviews: [],
};

const volunteerRecord = () => ({
  ...store.volunteer,
  tShirtSize: "M",
  emergencyContactName: "Sita",
  emergencyContactPhone: "9876500002",
  availability: [],
  languagesSpoken: null,
  dietaryRestrictions: null,
  medicalCertification: false,
  submittedAt: store.volunteer.reappealedAt,
  assignedRole: null,
  assignedStation: null,
  assignedSector: null,
  supervisorName: null,
  supervisorPhone: null,
  shiftStart: null,
  shiftEnd: null,
  dutyStatus: "OFF_DUTY",
  dutyStatusAt: null,
  checklist: {},
});

function appealRoutes({ req, path, body, user, send }) {
  const staff = user?.role === "SUPER_ADMIN";
  const json = (status, payload) => (send(status, payload), true);
  if (path === "/admin/appeals/summary" && req.method === "GET") {
    if (!staff) return json(403, { statusCode: 403, message: "Forbidden" });
    const volunteer = store.volunteer.status === "pending" ? 1 : 0;
    const sponsorOffers = ["PENDING", "IN_DISCUSSION"].includes(store.offer.status) ? 1 : 0;
    const counts = { profiles: 2, runnerLimit: 2, communityLimit: 1, memberLimit: 0, lateEntry: 0, volunteer, sponsorOffers };
    return json(200, { ...counts, total: Object.values(counts).reduce((a, b) => a + b, 0) });
  }
  if (path === "/admin/volunteer-appeals" && req.method === "GET") return staff ? json(200, [store.volunteer]) : json(403, { message: "Forbidden" });
  if (path === `/admin/volunteer-appeals/${VOLUNTEER_ID}/review` && req.method === "POST") {
    store.reviews.push({ path, body });
    if (store.volunteer.status !== "pending") return json(409, { statusCode: 409, message: "This re-appeal was already decided. Reload to see the decision." });
    store.volunteer.status = body.decision === "approve" ? "approved" : "rejected";
    if (body.decision === "reject") store.volunteer.rejectionNote = body.note ?? null;
    return json(200, volunteerRecord());
  }
  if (path === "/admin/sponsor-submissions" && req.method === "GET") return json(200, { offers: [store.offer], giveaways: [] });
  if (path === `/admin/sponsor-offers/${OFFER_ID}/review` && req.method === "POST") {
    store.reviews.push({ path, body });
    store.offer.status = body.decision === "approve" ? "APPROVED" : body.decision === "discuss" ? "IN_DISCUSSION" : "REJECTED";
    store.offer.adminNote = body.note ?? null;
    return json(200, store.offer);
  }
  if (path === "/volunteers" && req.method === "GET") return json(200, { total: 1, count: 1, volunteers: [volunteerRecord()] });
  if (path === `/volunteers/${VOLUNTEER_ID}/reject` && req.method === "POST") {
    store.reviews.push({ path, body });
    store.volunteer.status = "rejected";
    store.volunteer.rejectionNote = body.note ?? null;
    return json(200, volunteerRecord());
  }
  return false;
}

const admin = new Browser();
const ok = (body) => assert.match(body, /"success":true/, body.slice(0, 300));

before(async () => {
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  api = await startMockApi({ routes: async (ctx) => appealRoutes(ctx) || adminRead(ctx) });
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
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("admin Appeals section", () => {
  it("the sidebar has an Appeals group with every queue and live counts", async () => {
    const { status, html } = await admin.visit("/admin/dashboard");
    assert.equal(status, 200);
    const expected = {
      "/admin/appeals": "All Appeals (7 waiting)",
      "/admin/appeals/profiles": "Profile Approvals (2 waiting)",
      "/admin/appeals/runner-limit": "Runner Limit (50+) (2 waiting)",
      "/admin/appeals/community-limit": "Community Limit (5+) (1 waiting)",
      "/admin/appeals/member-limit": "Member Limit (100+)",
      "/admin/appeals/late-entry": "Late Entry",
      "/admin/appeals/volunteer": "Volunteer Re-appeals (1 waiting)",
      "/admin/appeals/sponsor-offer": "Sponsor Offers (1 waiting)",
    };
    assert.deepEqual(Object.fromEntries(Object.keys(expected).map((h) => [h, navLabel(html, h)])), expected);
    assert.match(text(html), /APPEALS|Appeals/);
  });

  it("the inbox lists every open appeal with the portal and screen it came from", async () => {
    const { status, html } = await admin.visit("/admin/appeals");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Waiting for a decision/);
    assert.match(t, /From Volunteer portal · My application > Re-appeal/);
    assert.match(t, /From Sponsor portal · Offers & Appeals/);
    assert.match(t, /From (Team|School|Company) portal · Squad roster > Appeal for 50\+ limit/);
    assert.match(t, /I can now attend both race days\./);
    assert.match(t, /Water station roles were full\./, "the rejection being appealed");
    assert.match(t, /#2 \(asked 2 times\)/);
    assert.match(t, /Overdue/, "a 5-day-old re-appeal is flagged");
    assert.match(html, /href="\/admin\/volunteers\?q=ravi\.vol%40example\.com"/, "links to the volunteer's record");
    assert.match(html, /href="\/admin\/sponsors"/);
    assert.match(t, /Export CSV/);
    assert.match(t, /Every portal/, "the From filter offers the portals in the list");
  });

  it("each new queue has its own page; unknown queues are not found", async () => {
    const v = text((await admin.visit("/admin/appeals/volunteer")).html);
    assert.match(v, /Volunteer re-appeals/);
    assert.match(v, /Ravi Kumar/);
    const s = text((await admin.visit("/admin/appeals/sponsor-offer")).html);
    assert.match(s, /Sponsor offers/);
    assert.match(s, /Hydration partner/);
    assert.match(s, /In discussion/, "sponsor offers can be put in discussion");
    assert.equal((await admin.visit("/admin/appeals/not-a-queue")).status, 404);
  });

  it("puts a sponsor offer in discussion with a note; it stays in the inbox", async () => {
    ok(await admin.action("/admin/appeals/sponsor-offer", "adminAppeals.ts", "reviewAppealAction", [{ kind: "sponsor-offer", id: OFFER_ID, decision: "discuss", note: "Send the sampling plan." }]));
    assert.deepEqual(store.reviews.at(-1), { path: `/admin/sponsor-offers/${OFFER_ID}/review`, body: { decision: "discuss", note: "Send the sampling plan." } });
    const t = text((await admin.visit("/admin/appeals")).html);
    assert.match(t, /Hydration partner/);
    assert.match(t, /Decision note: Send the sampling plan\./);
  });

  it("refuses decisions a queue does not offer", async () => {
    const res = await admin.action("/admin/appeals", "adminAppeals.ts", "reviewAppealAction", [{ kind: "volunteer", id: VOLUNTEER_ID, decision: "discuss" }]);
    assert.match(res, /Choose approve or reject/);
    const bad = await admin.action("/admin/appeals", "adminAppeals.ts", "reviewAppealAction", [{ kind: "volunteer", id: "../../users", decision: "reject" }]);
    assert.match(bad, /Unknown volunteer/);
  });

  it("the Volunteers page shows the re-appeal and links to Appeals", async () => {
    const t = text((await admin.visit("/admin/volunteers?q=ravi.vol")).html);
    assert.match(t, /Re-appeal: I can now attend both race days\./);
    assert.match(t, /Re-appealed 2x/);
    assert.match(t, /1 of them re-appeals · open in Appeals/);
  });

  it("rejects the volunteer re-appeal with a reason; the count drops", async () => {
    ok(await admin.action("/admin/appeals/volunteer", "adminAppeals.ts", "reviewAppealAction", [{ kind: "volunteer", id: VOLUNTEER_ID, decision: "reject", note: "  Still full, sorry.  " }]));
    assert.deepEqual(store.reviews.at(-1), { path: `/admin/volunteer-appeals/${VOLUNTEER_ID}/review`, body: { decision: "reject", note: "Still full, sorry." } });
    const { html } = await admin.visit("/admin/appeals/volunteer?status=all");
    const t = text(html);
    assert.match(t, /Rejected/);
    assert.match(t, /Decision note: Still full, sorry\./);
    assert.equal(navLabel(html, "/admin/appeals/volunteer"), "Volunteer Re-appeals", "no count once decided");
    // A second decision on the same appeal is refused by the API and reported, not swallowed.
    const again = await admin.action("/admin/appeals/volunteer", "adminAppeals.ts", "reviewAppealAction", [{ kind: "volunteer", id: VOLUNTEER_ID, decision: "approve" }]);
    assert.match(again, /already decided/);
  });

  it("rejecting from the Volunteers page sends the reason too", async () => {
    store.volunteer.status = "pending";
    ok(await admin.action("/admin/volunteers", "adminOps.ts", "adminRejectVolunteerAction", [VOLUNTEER_ID, "Roles are full."]));
    assert.deepEqual(store.reviews.at(-1), { path: `/volunteers/${VOLUNTEER_ID}/reject`, body: { note: "Roles are full." } });
  });
});
