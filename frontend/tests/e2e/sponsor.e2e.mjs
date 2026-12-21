// End-to-end test of the sponsor portal through the REAL Next.js production server against the mock API:
// the sponsor's pages (overview, offers & giveaways, profile), their server actions (submit, edit, withdraw,
// pause), and the organisers' review in the admin console, with each side seeing the other's changes.
//
//   npm run build && node --test tests/e2e/sponsor.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";
import { resetSponsor, sponsorRoutes, sponsorStore } from "./mock-sponsor-api.mjs";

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

const sponsor = new Browser();
const admin = new Browser();
const runner = new Browser();
const DELIVERABLES = "/dashboard/sponsor/deliverables";

before(async () => {
  resetSponsor();
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  api = await startMockApi({ routes: async (ctx) => sponsorRoutes(ctx) || adminRead(ctx) });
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
  await sponsor.login("brand@example.com", "correct-horse");
  await admin.login("admin@example.com", "correct-horse");
  await runner.login("runner@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("sponsor portal", () => {
  it("the overview shows the brand, honest labels and no made-up deliverables", async () => {
    const { status, html } = await sponsor.visit("/dashboard/sponsor");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Amrit Waters/);
    assert.match(t, /Tier of Interest/);
    assert.match(t, /Range chosen when you applied/);
    assert.match(t, /Approved Proposal Not added yet/);
    assert.doesNotMatch(t, /Committed package|Standard branding & VIP tent|VIP Enclosure passes/);
    assert.match(t, /No offers or giveaways submitted yet/);
  });

  it("the sidebar says Offers & Giveaways, not passes that do not exist", async () => {
    const t = text((await sponsor.visit(DELIVERABLES)).html);
    assert.match(t, /Offers & Giveaways/);
    assert.doesNotMatch(t, /Deliverables & Passes|Deliverables and passes/);
    assert.match(t, /Approved Proposal/);
    assert.match(t, /Application Status Approved/);
  });

  it("a sponsor submits an offer and a giveaway from the page; both appear for review", async () => {
    await sponsor.action(DELIVERABLES, "groupOps.ts", "createSponsorOfferAction", [
      { title: "Hydration at KM 10", offerCategory: "Hydration & Nutrition", description: "2,000 electrolyte bottles and 4 coolers.", estimatedValue: "₹1,50,000" },
    ]);
    await sponsor.action(DELIVERABLES, "groupOps.ts", "createSponsorGiveawayAction", [
      { title: "Energy gel in kit bag", distributionChannel: "KIT_BAG", quantity: "5000", targetAudience: "All runners", description: "One gel per runner kit.", couponCode: "run10" },
    ]);
    const s = sponsorStore();
    assert.deepEqual([s.offers.length, s.giveaways.length], [1, 1]);
    assert.equal(s.giveaways[0].couponCode, "RUN10");
    const page = (await sponsor.visit(DELIVERABLES)).html;
    assert.match(text(page), /Hydration at KM 10/); // the Offers tab is open by default
    assert.match(flight(page), /"title":"Energy gel in kit bag"/); // the Giveaways tab's data is on the page
    assert.match(text((await sponsor.visit("/dashboard/sponsor")).html), /Offer: Hydration at KM 10/);
  });

  it("the organisers see the items in the admin console and approve / reject them with a note", async () => {
    const page = await admin.visit("/admin/sponsors");
    assert.equal(page.status, 200);
    const t = text(page.html);
    assert.match(t, /Hydration at KM 10/);
    assert.match(t, /Energy gel in kit bag/);
    assert.match(t, /Amrit Waters/);

    const s = sponsorStore();
    await admin.action("/admin/sponsors", "adminOps.ts", "adminReviewSponsorOfferAction", [s.offers[0].id, "approve", "Welcome aboard"]);
    await admin.action("/admin/sponsors", "adminOps.ts", "adminReviewSponsorGiveawayAction", [s.giveaways[0].id, "reject", "Coupon unclear"]);
    assert.deepEqual([s.offers[0].status, s.offers[0].adminNote], ["APPROVED", "Welcome aboard"]);
    assert.deepEqual([s.giveaways[0].status, s.giveaways[0].adminNote], ["REJECTED", "Coupon unclear"]);
  });

  it("the sponsor sees the decisions and notes; approved items cannot be changed, rejected ones are resubmitted by editing", async () => {
    const page = (await sponsor.visit(DELIVERABLES)).html;
    assert.match(text(page), /Admin Note: Welcome aboard/);
    assert.match(flight(page), /"status":"REJECTED","adminNote":"Coupon unclear"/);

    const s = sponsorStore();
    const locked = await sponsor.action(DELIVERABLES, "groupOps.ts", "updateSponsorOfferAction", [s.offers[0].id, { title: "Changed after approval" }]);
    assert.match(locked, /Approved items cannot be edited/);
    assert.equal(s.offers[0].title, "Hydration at KM 10");

    await sponsor.action(DELIVERABLES, "groupOps.ts", "updateSponsorGiveawayAction", [s.giveaways[0].id, { couponCode: "GEL15" }]);
    assert.deepEqual([s.giveaways[0].status, s.giveaways[0].couponCode, s.giveaways[0].adminNote], ["PENDING", "GEL15", null]);
  });

  it("an approved giveaway can be paused; a pending one can be withdrawn", async () => {
    const s = sponsorStore();
    await admin.action("/admin/sponsors", "adminOps.ts", "adminReviewSponsorGiveawayAction", [s.giveaways[0].id, "approve", undefined, true]);
    await sponsor.action(DELIVERABLES, "groupOps.ts", "updateSponsorGiveawayAction", [s.giveaways[0].id, { isActive: false }]);
    assert.equal(s.giveaways[0].isActive, false);
    assert.match(flight((await sponsor.visit(DELIVERABLES)).html), /"title":"Energy gel in kit bag"[^}]*"isActive":false|"isActive":false[^}]*"title":"Energy gel in kit bag"/);

    await sponsor.action(DELIVERABLES, "groupOps.ts", "createSponsorOfferAction", [
      { title: "Recovery zone", offerCategory: "Recovery", description: "Foam rollers and a stretching area at the finish." },
    ]);
    const pending = s.offers.find((o) => o.title === "Recovery zone");
    await sponsor.action(DELIVERABLES, "groupOps.ts", "deleteSponsorOfferAction", [pending.id]);
    assert.ok(!s.offers.some((o) => o.title === "Recovery zone"));
  });

  it("the approved proposal is shown read-only in the profile and cannot be rewritten", async () => {
    const s = sponsorStore();
    s.profile.proposalDeliverables = "Branding at all water stations";
    const { html } = await sponsor.visit("/dashboard/sponsor/profile");
    assert.match(text(html), /Locked after approval/);
    assert.match(html, /<textarea[^>]*id="pp-del"[^>]*readOnly|<textarea[^>]*readOnly[^>]*id="pp-del"|<textarea[^>]*id="pp-del"[^>]*readonly|<textarea[^>]*readonly[^>]*id="pp-del"/i);
    const res = await sponsor.action("/dashboard/sponsor/profile", "groupOps.ts", "updatePartnerProfileAction", [
      { firstName: "Riya", lastName: "Brand", businessName: "Amrit Waters", proposalDeliverables: "Everything for free" },
    ]);
    assert.match(res, /locked/);
    assert.equal(s.profile.proposalDeliverables, "Branding at all water stations");
  });

  it("other accounts cannot open the sponsor portal or the sponsor admin page", async () => {
    const asRunner = await runner.visit("/dashboard/sponsor/deliverables");
    assert.ok(!asRunner.chain.at(-1).startsWith("/dashboard/sponsor"), `runner ended at ${asRunner.chain.at(-1)}`);
    const runnerAdmin = await runner.visit("/admin/sponsors");
    assert.ok(!runnerAdmin.chain.at(-1).startsWith("/admin"), `runner ended at ${runnerAdmin.chain.at(-1)}`);
    const sponsorAdmin = await sponsor.visit("/admin/sponsors");
    assert.ok(!sponsorAdmin.chain.at(-1).startsWith("/admin"), `sponsor ended at ${sponsorAdmin.chain.at(-1)}`);
  });
});
