// End-to-end test of vendor products and stall booking through the REAL Next.js production server against the mock
// API: the vendor's pages (overview, My products, Book a stall, Messages) and the organisers' pages (vendor list,
// vendor record, expo stalls), with each side seeing the other's changes.
//
//   npm run build && node --test tests/e2e/vendor.e2e.mjs
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { adminFixtures, adminRoutes } from "./mock-admin-api.mjs";
import { STALL_A, STALL_B, VENDOR_ID, resetVendor, vendorRoutes, vendorStore } from "./mock-vendor-api.mjs";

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

const vendor = new Browser();
const admin = new Browser();
const runner = new Browser();
const PRODUCTS = "/dashboard/vendor/products";
const STALLS = "/dashboard/vendor/stalls";
const MESSAGES = "/dashboard/vendor/messages";
const RECORD = `/admin/vendors/${VENDOR_ID}`;
const ok = (out) => /"success":true/.test(out);
const errorOf = (out) => out.match(/"error":"([^"]*)"/)?.[1];

before(async () => {
  resetVendor();
  const adminRead = adminRoutes(adminFixtures(), { failing: new Set(), reads: [] });
  api = await startMockApi({ routes: async (ctx) => vendorRoutes(ctx) || adminRead(ctx) });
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
  await vendor.login("vendor@example.com", "correct-horse");
  await admin.login("admin@example.com", "correct-horse");
  await runner.login("runner@example.com", "correct-horse");
});

after(async () => {
  next?.kill();
  await api?.close();
});

describe("vendor products and stall booking, both sides", () => {
  let chaiId;
  let coffeeId;

  it("both sidebars lead to the new pages", async () => {
    const v = await vendor.visit("/dashboard/vendor");
    assert.equal(v.status, 200);
    const t = text(v.html);
    assert.match(t, /My products/);
    assert.match(t, /Messages/);
    assert.match(t, /Product list: Not sent yet/);
    const a = text((await admin.visit("/admin/vendors")).html);
    assert.match(a, /Kiran Chai Point/);
    assert.match(a, /Products to review \(0\)/);
  });

  it("only staff open the vendor record; only vendors open the vendor pages", async () => {
    for (const who of [runner, vendor]) {
      const res = await who.visit(RECORD);
      assert.ok(!res.chain.at(-1).startsWith("/admin"), `the vendor record is closed (ended at ${res.chain.at(-1)})`);
    }
    for (const path of [PRODUCTS, MESSAGES]) {
      const res = await runner.visit(path);
      assert.ok(!res.chain.at(-1).startsWith("/dashboard/vendor"), `${path} is closed to a runner (ended at ${res.chain.at(-1)})`);
    }
    const out = await vendor.action(PRODUCTS, "vendorOps.ts", "reviewVendorProductsAction", [VENDOR_ID, "APPROVE"]);
    assert.ok(!ok(out), "a vendor cannot approve their own list");
    assert.equal(vendorStore().profile.productsStatus, "DRAFT");
  });

  it("a vendor cannot pay for a stall before the product list is approved", async () => {
    const out = await vendor.action(STALLS, "payments.ts", "startVendorStallPayment", [STALL_A]);
    assert.match(out, /approve your product list/);
    assert.equal(vendorStore().orders.length, 0);
    assert.match(text((await vendor.visit(STALLS)).html), /Get your product list approved first/);
  });

  it("the vendor lists products; bad input is refused before it reaches the API", async () => {
    const bad = await vendor.action(PRODUCTS, "vendorOps.ts", "createVendorProductAction", [{ name: "Chai", description: "Ginger tea", kind: "DRINK", priceMin: 50, priceMax: 10 }]);
    assert.match(errorOf(bad) ?? "", /highest price/);
    assert.ok(ok(await vendor.action(PRODUCTS, "vendorOps.ts", "createVendorProductAction", [{ name: "Masala chai", description: "Ginger tea in kulhads", kind: "DRINK", priceMin: 20, priceMax: 30 }])));
    assert.ok(ok(await vendor.action(PRODUCTS, "vendorOps.ts", "createVendorProductAction", [{ name: "Cold coffee", description: "Iced, 300 ml", kind: "DRINK", priceMin: 80, priceMax: 80 }])));
    [chaiId, coffeeId] = vendorStore().products.map((x) => x.id);
    const t = text((await vendor.visit(PRODUCTS)).html);
    assert.match(t, /Masala chai · ₹20–30/);
    assert.match(t, /Cold coffee · ₹80/);
  });

  it("sending the list reserves a stall with power; a stall without power is refused for a vendor who needs it", async () => {
    const noPower = await vendor.action(PRODUCTS, "vendorOps.ts", "submitVendorProductsAction", [STALL_B]);
    assert.match(errorOf(noPower) ?? "", /no power point/);
    assert.ok(ok(await vendor.action(PRODUCTS, "vendorOps.ts", "submitVendorProductsAction", [STALL_A])));
    const s = vendorStore();
    assert.equal(s.profile.productsStatus, "SUBMITTED");
    assert.equal(s.stalls[0].holdKind, "REVIEW");
    assert.ok(s.adminAlerts.includes("Products to review: Kiran Chai Point"));
    assert.match(text((await vendor.visit(PRODUCTS)).html), /Stall F-01 is held for you/);

    const list = text((await admin.visit("/admin/vendors")).html);
    assert.match(list, /Products to review \(1\)/);
    assert.match(list, /Review products/);
    const stalls = text((await admin.visit("/admin/expo-stalls")).html);
    assert.match(stalls, /Reserved while products are reviewed/);
    assert.match(stalls, /Power ₹500/);
    assert.match(stalls, /No power point/);
  });

  it("the review is refused on an old copy; approving with one item not allowed opens payment for fee + power", async () => {
    const page = await admin.visit(RECORD);
    assert.equal(page.status, 200);
    assert.match(text(page.html), /Masala chai/);
    const oldVersion = "2026-01-01T00:00:00.000Z";
    const stale = await admin.action(RECORD, "vendorOps.ts", "reviewVendorProductsAction", [VENDOR_ID, "APPROVE", undefined, [], oldVersion]);
    assert.match(errorOf(stale) ?? "", /changed after you opened it/);
    const needsNote = await admin.action(RECORD, "vendorOps.ts", "reviewVendorProductsAction", [VENDOR_ID, "CHANGES", ""]);
    assert.match(errorOf(needsNote) ?? "", /what to change/);

    const version = vendorStore().profile.productsUpdatedAt;
    const out = await admin.action(RECORD, "vendorOps.ts", "reviewVendorProductsAction", [
      VENDOR_ID,
      "APPROVE",
      "Welcome to the food court",
      [
        { id: chaiId, status: "APPROVED" },
        { id: coffeeId, status: "REJECTED", note: "Another stall has coffee" },
      ],
      version,
    ]);
    assert.ok(ok(out), out);
    assert.equal(vendorStore().stalls[0].holdKind, "PAY");

    const t = text((await vendor.visit(PRODUCTS)).html);
    assert.match(t, /Your product list is approved/);
    assert.match(t, /Organisers: Another stall has coffee/);
    assert.match(t, /Not allowed/);
    const market = text((await vendor.visit(STALLS)).html);
    assert.match(market, /Stall \+ power \(incl\. GST\) ₹ ?5,500/);
    assert.match(market, /Kept for payment/);
    const pay = await vendor.action(STALLS, "payments.ts", "startVendorStallPayment", [STALL_A]);
    assert.match(pay, /"ok":true/);
    assert.equal(vendorStore().orders[0].amountPaise, 550_000);
    assert.match(text((await vendor.visit(MESSAGES)).html), /not allowed: Cold coffee/);
  });

  it("editing an approved list sends it back for review and closes payment again", async () => {
    assert.ok(ok(await vendor.action(PRODUCTS, "vendorOps.ts", "updateVendorProductAction", [chaiId, { description: "Now with cardamom" }])));
    assert.equal(vendorStore().profile.productsStatus, "DRAFT");
    const pay = await vendor.action(STALLS, "payments.ts", "startVendorStallPayment", [STALL_A]);
    assert.match(pay, /approve your product list/);
  });

  it("messages go both ways and staff-only notes never reach the vendor", async () => {
    assert.ok(ok(await vendor.action(MESSAGES, "vendorOps.ts", "sendVendorMessageAction", ["Can I get a second table?"])));
    assert.ok(vendorStore().adminAlerts.includes("Message from Kiran Chai Point"));
    assert.match(text((await admin.visit("/admin/vendors")).html), /1 new message/);
    assert.match(text((await admin.visit(RECORD)).html), /Can I get a second table\?/);
    assert.ok(ok(await admin.action(RECORD, "vendorOps.ts", "staffVendorMessageAction", [VENDOR_ID, "Yes, ask at the desk on move-in day."])));
    assert.ok(ok(await admin.action(RECORD, "vendorOps.ts", "staffVendorMessageAction", [VENDOR_ID, "STAFF ONLY: paid late last year", true])));
    assert.match(text((await vendor.visit("/dashboard/vendor")).html), /new message/);
    const page = await vendor.visit(MESSAGES);
    assert.match(text(page.html), /Yes, ask at the desk on move-in day/);
    assert.doesNotMatch(text(page.html) + flight(page.html), /STAFF ONLY/);
  });

  it("staff change a stall's price: an old copy is refused; the vendor holding it is told", async () => {
    const stall = vendorStore().stalls[0];
    const stale = await admin.action("/admin/expo-stalls", "vendorOps.ts", "updateExpoStallAction", [STALL_A, { fee: 6000, version: "2026-01-01T00:00:00.000Z" }]);
    assert.match(errorOf(stale) ?? "", /changed by someone else/);
    assert.ok(ok(await admin.action("/admin/expo-stalls", "vendorOps.ts", "updateExpoStallAction", [STALL_A, { fee: 6000, powerFee: 500, version: stall.updatedAt }])));
    assert.equal(stall.fee, 6000);
    assert.match(text((await vendor.visit(MESSAGES)).html), /changed to ₹6,000/);
    const bad = await admin.action("/admin/expo-stalls", "vendorOps.ts", "updateExpoStallAction", [STALL_A, { fee: 0 }]);
    assert.match(errorOf(bad) ?? "", /at least ₹1/);
  });
});
