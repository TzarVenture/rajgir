// End-to-end test of volunteer operations through the REAL Next.js production server against the mock API: the
// volunteer's pages (overview, shifts and check-in, messages, application) and the organisers' pages (volunteer list,
// volunteer record, race-day roster, stations, live race), with each side seeing the other's changes.
//
//   npm run build && node --test tests/e2e/volunteer.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";
import { APPLICANT_ID, RACE_ID, VOLUNTEER_ID, resetVolunteers, volunteerRoutes, volunteerStore } from "./mock-volunteer-api.mjs";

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

const volunteer = new Browser();
const admin = new Browser();
const runner = new Browser();
const sponsor = new Browser();
const ADMIN_RECORD = `/admin/volunteers/${VOLUNTEER_ID}`;
const SHIFTS = "/dashboard/volunteer/shift";
const MESSAGES = "/dashboard/volunteer/messages";
const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
/** A server action's result, read from the flight response. */
const ok = (out) => /"success":true/.test(out);
const errorOf = (out) => out.match(/"error":"([^"]*)"/)?.[1];

before(async () => {
  resetVolunteers();
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  api = await startMockApi({ routes: async (ctx) => volunteerRoutes(ctx) || adminRead(ctx) });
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
  await volunteer.login("volunteer@example.com", "correct-horse");
  await admin.login("admin@example.com", "correct-horse");
  await runner.login("runner@example.com", "correct-horse");
  await sponsor.login("brand@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("volunteer operations, both sides", () => {
  let stationId;
  let todayShift;
  let tomorrowShift;

  it("both sidebars lead to the new pages", async () => {
    const v = text((await volunteer.visit("/dashboard/volunteer")).html);
    assert.match(v, /Shifts and check-in/);
    assert.match(v, /Messages/);
    const a = await admin.visit("/admin/volunteers");
    assert.equal(a.status, 200);
    const t = text(a.html);
    assert.match(t, /Race-day Roster/);
    assert.match(t, /Volunteer Stations/);
    assert.match(t, /Asha Kumar/);
    assert.match(t, /Bimal Das/);
  });

  it("only staff open the admin volunteer pages; only volunteers open the volunteer pages", async () => {
    for (const path of ["/admin/volunteers", ADMIN_RECORD, "/admin/volunteer-roster", "/admin/volunteer-stations"]) {
      for (const who of [runner, sponsor, volunteer]) {
        const res = await who.visit(path);
        assert.ok(!res.chain.at(-1).startsWith("/admin"), `${path} is closed to non-staff (ended at ${res.chain.at(-1)})`);
      }
    }
    for (const path of [SHIFTS, MESSAGES]) {
      const res = await runner.visit(path);
      assert.ok(!res.chain.at(-1).startsWith("/dashboard/volunteer"), `${path} is closed to a runner (ended at ${res.chain.at(-1)})`);
    }
    // A volunteer cannot call a staff action either: the API refuses it.
    const out = await volunteer.action(SHIFTS, "volunteerOps.ts", "staffVolunteerMessageAction", [VOLUNTEER_ID, "I am staff now"]);
    assert.ok(!ok(out));
    assert.equal(volunteerStore().messages.length, 0);
  });

  it("staff create a station and it shows on the stations page", async () => {
    const out = await admin.action("/admin/volunteer-stations", "volunteerOps.ts", "createVolunteerStationAction", [
      { name: "KM 10 Water Point", role: "Water Stations", sector: "Sector B", kmMark: 10, capacity: 1 },
    ]);
    assert.ok(ok(out), out);
    stationId = volunteerStore().stations[0].id;
    const dup = await admin.action("/admin/volunteer-stations", "volunteerOps.ts", "createVolunteerStationAction", [{ name: "KM 10 Water Point", role: "Water Stations", capacity: 3 }]);
    assert.match(errorOf(dup) ?? "", /already exists/);
    assert.match(text((await admin.visit("/admin/volunteer-stations")).html), /KM 10 Water Point/);
  });

  it("staff give a shift for a race category; the volunteer sees it and confirms it", async () => {
    const out = await admin.action(ADMIN_RECORD, "volunteerOps.ts", "createVolunteerShiftAction", [
      VOLUNTEER_ID,
      { stationId, raceCategoryId: RACE_ID, startsAt: iso(Date.now() - HOUR / 2), endsAt: iso(Date.now() + 4 * HOUR), supervisorName: "Meera", supervisorPhone: "9800000000", instructions: "Bring a cap." },
    ]);
    assert.ok(ok(out), out);
    todayShift = volunteerStore().shifts[0];
    assert.equal(todayShift.raceCategoryId, RACE_ID);

    const page = text((await volunteer.visit(SHIFTS)).html);
    assert.match(page, /KM 10 Water Point/);
    assert.match(page, /Bring a cap/);
    assert.match(text((await volunteer.visit("/dashboard/volunteer")).html), /confirm/i);

    assert.ok(ok(await volunteer.action(SHIFTS, "volunteerOps.ts", "confirmVolunteerShiftAction", [todayShift.id])));
    assert.equal(volunteerStore().shifts[0].status, "CONFIRMED");
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /confirmed the shift/);
  });

  it("a full station is refused unless staff choose to go over capacity", async () => {
    const approve = await admin.action("/admin/volunteers", "volunteerOps.ts", "staffVolunteerDecisionAction", [APPLICANT_ID, "approve", undefined, volunteerStore().volunteers[1].updatedAt]);
    assert.ok(ok(approve), approve);
    const slot = { stationId, startsAt: iso(Date.now()), endsAt: iso(Date.now() + 2 * HOUR) };
    const full = await admin.action("/admin/volunteers", "volunteerOps.ts", "createVolunteerShiftAction", [APPLICANT_ID, slot]);
    assert.match(errorOf(full) ?? "", /full/);
    assert.ok(ok(await admin.action("/admin/volunteers", "volunteerOps.ts", "createVolunteerShiftAction", [APPLICANT_ID, { ...slot, allowOverCapacity: true }])));
  });

  it("the volunteer declines a later shift with a reason; staff see why and can move it", async () => {
    const out = await admin.action(ADMIN_RECORD, "volunteerOps.ts", "createVolunteerShiftAction", [
      VOLUNTEER_ID,
      { stationId, startsAt: iso(Date.now() + 24 * HOUR), endsAt: iso(Date.now() + 28 * HOUR), allowOverCapacity: true },
    ]);
    assert.ok(ok(out), out);
    tomorrowShift = volunteerStore().shifts.at(-1);
    assert.ok(ok(await volunteer.action(SHIFTS, "volunteerOps.ts", "declineVolunteerShiftAction", [tomorrowShift.id, "Family function that morning"])));
    assert.equal(tomorrowShift.status, "DECLINED");
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /Family function that morning/);
    // Moving it to another time puts it back to the volunteer to confirm.
    const moved = await admin.action(ADMIN_RECORD, "volunteerOps.ts", "updateVolunteerShiftAction", [
      tomorrowShift.id,
      { startsAt: iso(Date.now() + 30 * HOUR), endsAt: iso(Date.now() + 33 * HOUR), version: tomorrowShift.updatedAt },
    ]);
    assert.ok(ok(moved), moved);
    assert.equal(tomorrowShift.status, "ASSIGNED");
  });

  it("an edit made from an old copy of the page is refused, not silently applied", async () => {
    const oldVersion = "2026-01-01T00:00:00.000Z";
    const out = await admin.action(ADMIN_RECORD, "volunteerOps.ts", "cancelVolunteerShiftAction", [tomorrowShift.id, "Not needed", oldVersion]);
    assert.match(errorOf(out) ?? "", /changed by someone else/);
    assert.equal(tomorrowShift.status, "ASSIGNED");
    const edit = await admin.action(ADMIN_RECORD, "volunteerOps.ts", "staffUpdateVolunteerAction", [VOLUNTEER_ID, { tShirtSize: "L", version: oldVersion }]);
    assert.match(errorOf(edit) ?? "", /changed by someone else/);
    assert.equal(volunteerStore().volunteers[0].tShirtSize, "M");
  });

  it("messages go both ways and staff-only notes never reach the volunteer", async () => {
    assert.ok(ok(await volunteer.action(MESSAGES, "volunteerOps.ts", "sendVolunteerMessageAction", ["Can I swap to the finish line?"])));
    assert.ok(volunteerStore().adminAlerts.some((a) => a.includes("finish line")), "staff are notified");
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /Can I swap to the finish line\?/);

    assert.ok(ok(await admin.action(ADMIN_RECORD, "volunteerOps.ts", "staffVolunteerMessageAction", [VOLUNTEER_ID, "Not this year, the finish is full."])));
    assert.ok(ok(await admin.action(ADMIN_RECORD, "volunteerOps.ts", "staffVolunteerMessageAction", [VOLUNTEER_ID, "STAFF ONLY: keep at KM 10", true])));
    const overview = text((await volunteer.visit("/dashboard/volunteer")).html);
    assert.match(overview, /unread|new message/i);
    const page = await volunteer.visit(MESSAGES);
    const t = text(page.html);
    assert.match(t, /Not this year, the finish is full/);
    assert.doesNotMatch(t + flight(page.html), /STAFF ONLY/);
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /STAFF ONLY: keep at KM 10/);
  });

  it("the volunteer checks in to their shift and the roster shows them on duty; staff check them out", async () => {
    const out = await volunteer.action(SHIFTS, "dashboard.ts", "volunteerCheckIn", [{}]);
    assert.ok(ok(out), out);
    const roster = await admin.visit("/admin/volunteer-roster");
    assert.equal(roster.status, 200);
    const t = text(roster.html);
    assert.match(t, /Asha Kumar/);
    assert.match(t, /On duty/i);
    const att = volunteerStore().attendance[0];
    assert.equal(att.shiftId, todayShift.id);
    assert.ok(ok(await admin.action("/admin/volunteer-roster", "volunteerOps.ts", "staffVolunteerCheckOutAction", [att.id])));
    assert.ok(att.checkOutAt);
    assert.match(text((await volunteer.visit(MESSAGES)).html), /Checked out by the volunteer desk/);
  });

  it("an announcement reaches every volunteer at the station", async () => {
    const out = await admin.action("/admin/volunteer-roster", "volunteerOps.ts", "announceToVolunteersAction", [{ title: "Water truck late", body: "Use the reserve crates first.", stationId }]);
    assert.ok(ok(out), out);
    assert.match(out, /"sent":2/);
    assert.match(text((await volunteer.visit(MESSAGES)).html), /Water truck late/);
  });

  it("an SOS alerts race control, shows on Live Race, and the volunteer sees it handled", async () => {
    const out = await volunteer.action("/dashboard/volunteer/incidents", "dashboard.ts", "reportIncident", [
      { type: "MEDICAL", severity: "CRITICAL", isSos: true, description: "Runner down near the tables." },
    ]);
    assert.ok(ok(out), out);
    assert.ok(volunteerStore().adminAlerts.some((a) => a.startsWith("SOS at KM 10 Water Point")), "race control is alerted");
    const live = await admin.visit("/admin/live-race");
    assert.equal(live.status, 200);
    assert.match(text(live.html), /Runner down near the tables/);
    const inc = volunteerStore().incidents[0];
    const stale = await admin.action("/admin/live-race", "adminOps.ts", "adminUpdateIncidentAction", [inc.id, "ACKNOWLEDGED", undefined, "2026-01-01T00:00:00.000Z"]);
    assert.match(errorOf(stale) ?? "", /already updated/);
    assert.ok(ok(await admin.action("/admin/live-race", "adminOps.ts", "adminUpdateIncidentAction", [inc.id, "RESOLVED", "Medics took over", inc.updatedAt])));
    assert.equal(inc.handledBy, "admin@example.com");
    assert.match(text((await volunteer.visit(MESSAGES)).html), /resolved your report/);
  });

  it("the volunteer edits their own details; staff see the change in the thread", async () => {
    const out = await volunteer.action("/dashboard/volunteer/application", "volunteerOps.ts", "updateMyVolunteerDetailsAction", [{ tShirtSize: "XL" }]);
    assert.ok(ok(out), out);
    assert.equal(volunteerStore().volunteers[0].tShirtSize, "XL");
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /updated their tShirtSize|updated their/);
  });

  it("withdrawing frees the shifts; the volunteer can ask to rejoin and staff approve again", async () => {
    assert.ok(ok(await volunteer.action("/dashboard/volunteer/application", "volunteerOps.ts", "withdrawVolunteeringAction", ["Moving city for work"])));
    const v = volunteerStore().volunteers[0];
    assert.equal(v.status, "withdrawn");
    assert.ok(volunteerStore().shifts.filter((s) => s.volunteerId === VOLUNTEER_ID).every((s) => !["ASSIGNED", "CONFIRMED"].includes(s.status)));
    assert.equal(v.assignedStation, null);
    assert.match(text((await admin.visit(ADMIN_RECORD)).html), /Moving city for work/);

    assert.ok(ok(await volunteer.action("/dashboard/volunteer/application", "volunteerOps.ts", "rejoinVolunteeringAction", [])));
    assert.equal(v.status, "pending");
    assert.ok(ok(await admin.action(ADMIN_RECORD, "volunteerOps.ts", "staffVolunteerDecisionAction", [VOLUNTEER_ID, "approve", undefined, v.updatedAt])));
    assert.equal(v.status, "approved");
    assert.match(text((await volunteer.visit(MESSAGES)).html), /Application approved/);
  });

  it("a station with shift history cannot be deleted", async () => {
    const out = await admin.action("/admin/volunteer-stations", "volunteerOps.ts", "deleteVolunteerStationAction", [stationId]);
    assert.match(errorOf(out) ?? "", /Switch it off/);
    assert.equal(volunteerStore().stations.length, 1);
  });
});
