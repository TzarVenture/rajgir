// End-to-end test of "choose my race later" through the REAL Next.js production server against the
// mock API: a runner signs up without a race (or because none is open), lands in the runner portal,
// picks a race there and goes on to pay. Also checks that closed / not-yet-open / full races are never
// offered for booking on the public pages.
//
//   npm run build && npm run test:e2e
//
// The two server actions (submitRunnerRegistration, chooseRunnerRace) are invoked the way the browser
// does it (Next-Action header + JSON arguments), using their ids from the build's server manifest.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";

const FRONTEND_DIR = fileURLToPath(new URL("../..", import.meta.url));

/** One race open, one opening in the future, one closed, one full. */
const EVENTS = [
  { id: "c-21", distance: "21.1 KM", title: "Half Marathon", fee: 1500, minAge: 16, startTime: "05:45", cutoffMinutes: 210, capacity: 2000, isTimed: true, isActive: true, spotsLeft: 1500, registrationOpensAt: null, registrationClosesAt: "2099-12-31T18:29:00.000Z" },
  { id: "c-42", distance: "42.2 KM", title: "Full Marathon", fee: 2000, minAge: 18, startTime: "05:00", cutoffMinutes: 360, capacity: 1000, isTimed: true, isActive: true, spotsLeft: 1000, registrationOpensAt: "2098-12-31T18:30:00.000Z", registrationClosesAt: null },
  { id: "c-10", distance: "10 KM", title: "10K Run", fee: 900, minAge: 14, startTime: "06:00", cutoffMinutes: 120, capacity: 3000, isTimed: true, isActive: true, spotsLeft: 3000, registrationOpensAt: null, registrationClosesAt: "2020-01-01T00:00:00.000Z" },
  { id: "c-5", distance: "5 KM", title: "5K Fun Run", fee: 600, minAge: 10, startTime: "06:30", cutoffMinutes: 90, capacity: 10, isTimed: false, isActive: true, spotsLeft: 0, registrationOpensAt: null, registrationClosesAt: null },
];

const DETAILS = {
  dateOfBirth: "1992-04-12",
  gender: "Female",
  bibName: "NEHA",
  bloodGroup: "B+",
  tshirtSize: "S",
  emergencyName: "Amit Runner",
  emergencyRelation: "Spouse",
  emergencyPhone: "9123456780",
  city: "Patna",
  state: "Bihar",
  pincode: "800001",
  country: "India",
  waiverAgreed: true,
};

/** The runner's state in the mock API, mirroring the real one: nothing -> saved details (draft) -> race entry. */
const runner = { draft: null, entry: null, calls: [] };

const isBookable = (c, now = Date.now()) =>
  c.isActive &&
  c.spotsLeft > 0 &&
  !(c.registrationOpensAt && now < Date.parse(c.registrationOpensAt)) &&
  !(c.registrationClosesAt && now >= Date.parse(c.registrationClosesAt));

function runnerRoutes({ req, path, body, user, send }) {
  if (user?.id !== "u-runner") return false;
  const identity = { firstName: user.firstName, lastName: user.lastName, fullName: `${user.firstName} ${user.lastName}`, email: user.email, phone: user.phone };

  if (path === "/registrations/me") {
    if (runner.entry) send(200, { registered: true, role: "RUNNER", status: runner.entry.paymentStatus, profile: { ...runner.entry, ...identity }, user: identity });
    else if (runner.draft) send(200, { registered: true, role: "RUNNER", status: "AWAITING_RACE", profile: { ...runner.draft, raceChosen: false, ...identity }, user: identity });
    else send(200, { registered: false });
    return true;
  }
  if (path === "/runners/me" && req.method === "GET") {
    if (runner.entry) send(200, { ...runner.entry, ...identity });
    else if (runner.draft) send(404, { statusCode: 404, code: "RACE_NOT_CHOSEN", message: "Choose your race first." });
    else send(404, { statusCode: 404, message: "No runner registration found for this account." });
    return true;
  }
  if (path === "/runners/register" && req.method === "POST") {
    runner.calls.push({ path, body });
    if (runner.draft || runner.entry) return send(409, { statusCode: 409, message: "You are already registered." }), true;
    if (body.raceLater === true) {
      runner.draft = { id: "draft-1", ...body, raceLater: undefined };
      send(201, { success: true, raceLater: true, registrationNumber: null, runnerName: identity.fullName, bibName: body.bibName, distance: null, raceTitle: null, email: user.email, paymentStatus: null, qrToken: null });
      return true;
    }
    send(400, { statusCode: 400, message: "mock: only raceLater sign-ups are exercised here" });
    return true;
  }
  if (path === "/runners/me/race" && req.method === "POST") {
    runner.calls.push({ path, body });
    if (runner.entry) return send(409, { statusCode: 409, code: "RACE_ALREADY_CHOSEN", message: "You have already chosen your race." }), true;
    if (!runner.draft) return send(404, { statusCode: 404, message: "Register as a runner first." }), true;
    const cat = EVENTS.find((c) => c.distance === body.categoryDistance);
    if (!cat) return send(400, { statusCode: 400, message: `${body.categoryDistance} is not a race category.` }), true;
    if (!isBookable(cat)) {
      return send(400, { statusCode: 400, code: "REGISTRATION_CLOSED", message: `Registration for ${cat.distance} is not open.` }), true;
    }
    const details = { ...runner.draft };
    delete details.id;
    runner.entry = {
      id: "reg-1",
      ...details,
      registrationNumber: "RJG-2027-21K-0001",
      distance: cat.distance,
      raceTitle: cat.title,
      raceCategory: { distance: cat.distance, title: cat.title, startTime: cat.startTime, cutoffMinutes: cat.cutoffMinutes, isTimed: cat.isTimed },
      baseFee: cat.fee,
      grossAmount: cat.fee,
      discountAmount: 0,
      netAmount: cat.fee,
      selectedAddons: [],
      paymentStatus: "PENDING",
      ageOnRaceDay: 34,
      qrCodeToken: null,
      createdAt: new Date().toISOString(),
    };
    runner.draft = null;
    send(201, { success: true, raceLater: false, registrationNumber: runner.entry.registrationNumber, runnerName: identity.fullName, bibName: details.bibName, distance: cat.distance, raceTitle: cat.title, email: user.email, paymentStatus: "PENDING", qrToken: null });
    return true;
  }
  return false;
}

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
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

/** Server action ids from the production build (the browser gets the same ids in its JS bundle). */
function actionId(exportedName) {
  const manifest = JSON.parse(readFileSync(new URL("../../.next/server/server-reference-manifest.json", import.meta.url), "utf8"));
  const found = Object.entries(manifest.node).find(([, v]) => v.exportedName === exportedName && String(v.filename).replace(/\\/g, "/").endsWith("app/actions/registerRunner.ts"));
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
  /** Calls a server action from `pagePath` as the React client does; returns the raw RSC response text. */
  async action(pagePath, exportedName, arg) {
    const res = await this.request(pagePath, {
      method: "POST",
      body: JSON.stringify([arg]),
      headers: { "next-action": actionId(exportedName), "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: new URL(base).origin },
    });
    assert.equal(res.status, 200, `${exportedName} answered ${res.status}`);
    return res.text();
  }
}

before(async () => {
  api = await startMockApi({ routes: runnerRoutes, events: EVENTS });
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
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("public pages never offer a race that cannot be booked", () => {
  // /races is for signed-in visitors (like the admin console test, which visits it as staff).
  const visitor = new Browser();
  before(async () => {
    await visitor.login("staff@example.com", "correct-horse");
  });

  it("the races page labels closed, not-yet-open and full races and sends them to sign-up with the race chosen later", async () => {
    const { status, html } = await visitor.visit("/races");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Opens 1 Jan 2099/);
    assert.match(body, /Registration closed/);
    assert.match(body, /Sold out/);
    assert.match(html, /href="\/register\/runner\?distance=21\.1%20KM"/, "the open race links straight to it");
    for (const closed of ["42.2%20KM", "10%20KM", "5%20KM"]) {
      assert.doesNotMatch(html, new RegExp(`href="/register/runner\\?distance=${closed}"`), `${closed} is not offered for booking`);
    }
    assert.match(html, /href="\/register\/runner\?race=later"/);
  });

  it("the home page race chips follow the same rule", async () => {
    const { status, html } = await new Browser().visit("/");
    assert.equal(status, 200);
    assert.match(html, /href="\/register\/runner\?distance=21\.1%20KM"/);
    assert.doesNotMatch(html, /href="\/register\/runner\?distance=10%20KM"/);
  });
});

describe("a runner chooses their race later, from the portal", () => {
  const browser = new Browser();

  before(async () => {
    await browser.login("runner@example.com", "correct-horse");
  });

  it("the registration form offers 'choose later' next to the open race", async () => {
    const { status, html } = await browser.visit("/register/runner");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Choose later/);
    assert.match(body, /Half Marathon/);
  });

  it("signing up with 'choose later' saves the details without a race", async () => {
    const out = await browser.action("/register/runner", "submitRunnerRegistration", { ...DETAILS, raceLater: true });
    assert.match(out, /"success":true/);
    assert.match(out, /"raceLater":true/);
    const call = runner.calls.find((c) => c.path === "/runners/register");
    assert.equal(call.body.raceLater, true);
    assert.ok(!("categoryDistance" in call.body), "no race is sent");
    assert.ok(runner.draft, "details saved");
  });

  it("the portal overview asks them to choose a race and lists what is open", async () => {
    const { status, html, chain } = await browser.visit("/dashboard/runner");
    assert.equal(status, 200, chain.join(" -> "));
    const body = text(html);
    assert.match(body, /Next step: choose your race/);
    assert.match(body, /1 race is open for registration/);
    assert.match(body, /Your saved runner details/);
  });

  it("race-specific pages wait for the race; registering again and paying lead to the race picker", async () => {
    assert.match(text((await browser.visit("/dashboard/runner/bib")).html), /Choose your race first/);
    assert.equal((await browser.visit("/register/runner")).chain.at(-1), "/dashboard/runner/race");
    assert.equal((await browser.visit("/register/runner/pay")).chain.at(-1), "/dashboard/runner/race");
  });

  it("the race picker shows the races with only the open one selectable", async () => {
    const { status, html } = await browser.visit("/dashboard/runner/race");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Choose your race/);
    assert.match(body, /21\.1 KM/);
    assert.match(body, /Registration closed/);
    assert.match(body, /Continue to payment/);
  });

  it("a race that is not open is refused and the details stay saved", async () => {
    const out = await browser.action("/dashboard/runner/race", "chooseRunnerRace", { distance: "10 KM", selectedAddons: [] });
    assert.match(out, /"success":false/);
    assert.match(out, /Registration for 10 KM is not open/);
    assert.ok(runner.draft && !runner.entry);
  });

  it("choosing the open race creates the entry; the runner goes on to pay", async () => {
    const out = await browser.action("/dashboard/runner/race", "chooseRunnerRace", { distance: "21.1 KM", selectedAddons: [] });
    assert.match(out, /"success":true/);
    assert.match(out, /RJG-2027-21K-0001/);
    assert.deepEqual(runner.calls.at(-1).body, { categoryDistance: "21.1 KM", selectedAddons: [] });

    const picker = await browser.visit("/dashboard/runner/race");
    // Multi-race: with one race chosen, the picker stays open for an additional race.
    assert.equal(picker.chain.at(-1), "/dashboard/runner/race");
    assert.match(text(picker.html), /Register for another race/);
    assert.equal((await browser.visit("/register/runner")).chain.at(-1), "/register/runner/pay", "unpaid entry: registration form leads to payment");
  });

  it("the overview of an unpaid entry leads with payment and shows only what a runner needs", async () => {
    const { status, html, chain } = await browser.visit("/dashboard/runner");
    assert.equal(status, 200, chain.join(" -> "));
    const body = text(html);
    assert.match(body, /Complete your payment/);
    assert.match(body, /Pay now/);
    assert.match(body, /Number not allotted yet/);
    assert.match(body, /Race day/);
    assert.match(body, /Training plan/);
    assert.doesNotMatch(body, /Original registration record|Your checklist|Shortcuts|Chip timed/);
    // The account menu is in the top bar, and the sidebar holds no separate user block.
    assert.match(html, /aria-label="Account menu for /);
    assert.doesNotMatch(html, /class="pt-user"/);
  });
});
