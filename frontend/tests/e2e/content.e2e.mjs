// End-to-end test of results & media publishing through the REAL Next.js production server against the mock API.
//
//   npm run build && node --test tests/e2e/content.e2e.mjs
//
// Covers: public /media and /results pages show only what is published; results stay hidden until the race is
// published from the admin console (and then appear at once, despite the public page cache); the admin publishing
// pages are Super Admin only; the upload route checks origin, session and target.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { IDS, contentAdminRoutes, contentPublicRoutes, contentState } from "./mock-content-api.mjs";

const FRONTEND_DIR = fileURLToPath(new URL("../..", import.meta.url));
const state = contentState();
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

function actionId(exportedName) {
  const manifest = JSON.parse(readFileSync(new URL("../../.next/server/server-reference-manifest.json", import.meta.url), "utf8"));
  const found = Object.entries(manifest.node).find(([, v]) => v.exportedName === exportedName && String(v.filename).replace(/\\/g, "/").endsWith("app/actions/adminContent.ts"));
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
    return { status: res.status, html: await res.text(), chain, headers: res.headers };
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
  async action(pagePath, exportedName, args) {
    const res = await this.request(pagePath, {
      method: "POST",
      body: JSON.stringify(args),
      headers: { "next-action": actionId(exportedName), "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: new URL(base).origin },
    });
    assert.equal(res.status, 200, `${exportedName} answered ${res.status}`);
    return res.text();
  }
  upload(query, { origin = new URL(base).origin, file = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: "image/jpeg" }) } = {}) {
    const form = new FormData();
    if (file) form.set("file", file, "IMG_9.jpg");
    form.set("caption", "Finish line");
    return this.request(`/api/admin/content/upload?${query}`, { method: "POST", body: form, headers: origin ? { origin } : {} });
  }
}

const visitor = new Browser();
const admin = new Browser();
const runner = new Browser();

before(async () => {
  api = await startMockApi({ routes: contentAdminRoutes(state), publicRoutes: contentPublicRoutes(state) });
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

describe("public media pages show only published content", () => {
  it("the media hub lists the live press release and videos, never drafts or scheduled items", async () => {
    const { status, html } = await visitor.visit("/media");
    assert.equal(status, 200);
    const body = text(html);
    assert.match(body, /Rajgir Marathon route announced/);
    assert.match(body, /Course preview/);
    assert.doesNotMatch(body, /Embargoed future announcement/, "scheduled release stays hidden until its time");
    assert.doesNotMatch(body, /Secret draft album/);
  });

  it("a press release has its own page; a scheduled one is not found", async () => {
    const { status, html } = await visitor.visit("/media/press-releases/route-announced");
    assert.equal(status, 200);
    assert.match(text(html), /First paragraph\. Second paragraph\./);
    assert.equal((await visitor.visit("/media/press-releases/future-news")).status, 404);
  });

  it("videos load the player only on play (no third-party frame in the page)", async () => {
    const { html, headers } = await visitor.visit("/media/videos");
    assert.match(text(html), /Course preview/);
    assert.match(html, /aria-label="Play Course preview"/);
    assert.doesNotMatch(html, /<iframe/);
    const csp = headers.get("content-security-policy") ?? headers.get("content-security-policy-report-only") ?? "";
    assert.match(csp, /frame-src[^;]*https:\/\/www\.youtube-nocookie\.com/);
  });

  it("the press kit lists its downloads", async () => {
    const body = text((await visitor.visit("/media/downloads")).html);
    assert.match(body, /Fact sheet/);
    assert.match(body, /Download \(117\.2 KB\)|Download \(117 KB\)/);
  });

  it("albums open on their own page only; drafts are not found", async () => {
    assert.equal((await visitor.visit("/results/photos/start-line")).status, 200);
    assert.equal((await visitor.visit("/media/photos/start-line")).status, 404, "a race-day album is not a media album");
    assert.equal((await visitor.visit("/media/photos/secret-draft")).status, 404);
  });

  it("runners find their race photos by bib", async () => {
    const { html } = await visitor.visit("/results/photos?q=1001");
    assert.match(text(html), /Photos for bib 1001/);
    assert.match(html, /files\.example\.com\/a1\.jpg/);
    assert.match(text((await visitor.visit("/results/photos?q=4242")).html), /No photos are tagged with this bib yet/);
  });
});

describe("results stay hidden until the race is published", () => {
  it("before publishing there is no leaderboard, result page or search hit", async () => {
    assert.match(text((await visitor.visit("/results")).html), /Official results are published here after race day/);
    assert.equal((await visitor.visit("/results/leaderboards/21k")).status, 404);
    assert.equal((await visitor.visit(`/results/runner/${IDS.result1}`)).status, 404);
    assert.match(text((await visitor.visit("/results/certificates?q=asha")).html), /No published result matches/);
  });

  it("an import with a bad row is checked and nothing is saved", async () => {
    const out = await admin.action("/admin/results", "importResultsAction", [IDS.race21, [{ bib: "1001", status: "FINISHED", netTime: "1:41:55" }, { bib: "9999", status: "FINISHED", netTime: "1:50:00" }], { dryRun: true, calculateRanks: true }]);
    assert.match(out, /Bib 9999 is not registered/);
    assert.equal(state.imports.at(-1).dryRun, true);
  });

  it("publishing from the admin console shows the results at once and notifies runners once", async () => {
    await admin.action("/admin/results", "releaseResultsAction", [IDS.race21, "publish", true, "Provisional results."]);
    assert.deepEqual(state.notified, [IDS.race21]);

    const hub = text((await visitor.visit("/results")).html);
    assert.match(hub, /21K/);
    assert.match(hub, /Half Marathon/);

    const board = await visitor.visit("/results/leaderboards/21k");
    assert.equal(board.status, 200);
    const boardText = text(board.html);
    assert.match(boardText, /Asha Runner/);
    assert.match(boardText, /1:41:55/);
    assert.match(boardText, /Provisional results\./);
    assert.doesNotMatch(text((await visitor.visit("/results/leaderboards/21k?gender=M")).html), /Asha Runner/);

    const page = text((await visitor.visit(`/results/runner/${IDS.result1}`)).html);
    assert.match(page, /Official result/);
    assert.match(page, /Finisher certificate/);
    assert.match(page, /10 km/, "splits");
    assert.match(text((await visitor.visit("/results/certificates?q=asha")).html), /Asha Runner/);

    const dnf = text((await visitor.visit(`/results/runner/${IDS.result2}`)).html);
    assert.match(dnf, /Did not finish/);
    assert.doesNotMatch(dnf, /Finisher certificate/);
  });
});

describe("admin publishing pages", () => {
  const PAGES = ["/admin/results", "/admin/media", "/admin/media?tab=videos", `/admin/media/${IDS.album}`, "/admin/press-releases", `/admin/press-releases/${IDS.press}`, "/admin/press-kit"];

  it("are only for signed-in staff", async () => {
    const anon = await new Browser().visit("/admin/results");
    assert.equal(anon.chain[1], "/login?redirect=%2Fadmin%2Fresults");
    const r = await runner.visit("/admin/media");
    assert.ok(!r.chain.at(-1).startsWith("/admin"), `runner ended at ${r.chain.at(-1)}`);
  });

  for (const path of PAGES) {
    it(`${path} renders inside the console`, async () => {
      const { status, html } = await admin.visit(path);
      assert.equal(status, 200);
      const body = text(html);
      assert.match(html, /<h1[^>]*>[^<]+<\/h1>/);
      assert.match(body, /Log out/);
      assert.doesNotMatch(body, /Could not load/);
    });
  }

  it("show what each list holds", async () => {
    assert.match(text((await admin.visit("/admin/results")).html), /RM27-21K-000001/);
    const album = text((await admin.visit(`/admin/media/${IDS.album}`)).html);
    assert.match(album, /Start line/);
    assert.match(album, /Bibs 1001/);
    assert.match(text((await admin.visit("/admin/press-releases")).html), /Scheduled/, "a future publish time reads as scheduled");
  });

  it("unknown ids are not found", async () => {
    assert.equal((await admin.visit("/admin/media/not-a-uuid")).status, 404);
    assert.equal((await admin.visit("/admin/press-releases/99999999-9999-4999-8999-999999999999")).status, 404);
  });
});

describe("upload route", () => {
  it("forwards a photo to the API as multipart for a Super Admin", async () => {
    const res = await admin.upload(`target=album-photo&id=${IDS.album}`);
    assert.equal(res.status, 200, await res.clone().text());
    assert.match(state.uploads.at(-1).contentType, /^multipart\/form-data/);
    assert.equal(state.uploads.at(-1).albumId, IDS.album);
  });

  it("refuses other sites, signed-out visitors, non-staff, unknown targets and empty files", async () => {
    assert.equal((await admin.upload(`target=album-photo&id=${IDS.album}`, { origin: "https://evil.example" })).status, 403);
    assert.equal((await new Browser().upload(`target=album-photo&id=${IDS.album}`)).status, 401);
    assert.equal((await runner.upload(`target=album-photo&id=${IDS.album}`)).status, 403, "the API refuses non-staff");
    assert.equal((await admin.upload("target=album-photo&id=not-a-uuid")).status, 400);
    assert.equal((await admin.upload("target=anything")).status, 400);
    assert.equal((await admin.upload(`target=album-photo&id=${IDS.album}`, { file: null })).status, 400);
  });
});
