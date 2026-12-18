// End-to-end test of the community pages through the REAL Next.js production server against the mock API:
// the list, the create page, and a community's info page (About / Members / Requests / Settings) as the
// owner, a member and an outsider, plus one server action (edit the group info).
//
//   npm run build && npm run test:e2e
//
// Set COMMUNITY_E2E_KEEP=1 to leave the servers running and print the URLs and cookies (used for screenshots).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { startMockApi } from "./mock-api.mjs";
import { COMMUNITY_IDS, community, communityRoutes, resetCommunities } from "./mock-community-api.mjs";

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
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

function actionId(exportedName) {
  const manifest = JSON.parse(readFileSync(new URL("../../.next/server/server-reference-manifest.json", import.meta.url), "utf8"));
  const found = Object.entries(manifest.node).find(([, v]) => v.exportedName === exportedName && String(v.filename).replace(/\\/g, "/").endsWith("app/actions/community.ts"));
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
  async action(pagePath, exportedName, args) {
    const res = await this.request(pagePath, {
      method: "POST",
      body: JSON.stringify(args),
      headers: { "next-action": actionId(exportedName), "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: new URL(base).origin },
    });
    assert.equal(res.status, 200, `${exportedName} answered ${res.status}`);
    return res.text();
  }
}

const owner = new Browser();
const member = new Browser();
const outsider = new Browser();
const OWNED = `/community/${COMMUNITY_IDS.owned}`;

before(async () => {
  resetCommunities();
  api = await startMockApi({ routes: communityRoutes });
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
  await owner.login("captain@example.com", "correct-horse");
  await member.login("runner@example.com", "correct-horse");
  await outsider.login("outsider@example.com", "correct-horse");
  if (process.env.COMMUNITY_E2E_KEEP) {
    const jar = (b) => [...b.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    console.log(JSON.stringify({ base, owner: jar(owner), member: jar(member), outsider: jar(outsider) }));
  }
});

after(async () => {
  if (process.env.COMMUNITY_E2E_KEEP) await new Promise((r) => setTimeout(r, Number(process.env.COMMUNITY_E2E_KEEP) * 1000));
  next?.kill();
  await api?.close();
});

describe("community list (member-facing)", () => {
  it("shows my community with Chat and Manage, Discover cards, hides private communities from outsiders, and leaves creating to the panel", async () => {
    const { status, html } = await owner.visit("/community");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Your communities/);
    assert.match(t, /Rajgir Road Runners/);
    assert.match(t, /Manage/);
    assert.match(t, /Patna Pacers/);
    assert.doesNotMatch(t, /Secret School Squad/);
    assert.match(t, /Create and manage your communities/, "a slim link to the panel");
    assert.doesNotMatch(t, /You run 1 of 5 communities/, "the quota lives in the panel");
    assert.match(html, /href="\/dashboard\/communities\/[0-9a-f-]{36}(\?tab=requests)?"/, "Manage opens the panel");
  });

  it("old create links go to the panel", async () => {
    const page = await owner.visit("/community/new");
    assert.equal(page.chain.at(-1), "/dashboard/communities/new");
  });
});

describe("communities panel (user dashboard)", () => {
  it("lists the communities I run with the quota and a Create button", async () => {
    const { status, html } = await owner.visit("/dashboard/communities");
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /My Communities/);
    assert.match(t, /Rajgir Road Runners/);
    assert.match(t, /You run 1 of 5 communities/);
    assert.match(t, /Create Community/);
    assert.match(t, /Discover communities/);
  });

  it("offers a captain the create page with a roster picker; a runner never sees it", async () => {
    community.state.list[0].members.delete("u-captain");
    try {
      const page = await owner.visit("/dashboard/communities/new");
      assert.equal(page.status, 200);
      const form = text(page.html);
      assert.match(form, /Create a community/);
      assert.match(form, /You run 0 of 5 communities\s*; you can create 5 more/);
      assert.match(form, /Who can find and join/);
      assert.match(form, /Members/);
      assert.match(form, /Choose members/);
      assert.match(form, /3 runners in your roster/);
      assert.match(form, /Who can send messages/);
      assert.match(form, /Only admins/);
    } finally {
      resetCommunities();
    }
    const runner = await member.visit("/dashboard/communities/new");
    assert.equal(runner.chain.at(-1), "/dashboard/communities", "a runner is sent back to their communities");
  });

  it("at the community limit the create page offers a request for more instead of the form", async () => {
    community.quota.max = 1;
    community.quota.appeal = { status: "REJECTED", requested: 3, reason: "Two squads", submittedAt: "2026-11-20T00:00:00.000Z", decidedAt: "2026-11-21T00:00:00.000Z", note: "Use one community for now." };
    try {
      const list = text((await owner.visit("/dashboard/communities")).html);
      assert.match(list, /Request higher limit/);
      const page = text((await owner.visit("/dashboard/communities/new")).html);
      assert.match(page, /You have reached your community limit/);
      assert.match(page, /You run 1 of 1 communities/);
      assert.match(page, /Your request for 3 communities was declined/);
      assert.match(page, /Note from the organisers: Use one community for now/);
      assert.match(page, /Ask for more communities/);
      assert.doesNotMatch(page, /Who can find and join/, "no create form at the limit");
    } finally {
      resetCommunities();
    }
  });

  it("the owner manages members, requests and settings in the panel", async () => {
    const manage = `/dashboard/communities/${COMMUNITY_IDS.owned}`;
    const members = await owner.visit(manage);
    assert.equal(members.status, 200);
    const m = text(members.html);
    for (const tab of ["Members", "Join requests", "Settings"]) assert.match(m, new RegExp(tab));
    assert.ok(m.indexOf("Kiran Captain") < m.indexOf("Aarav Singh"), "owner first");
    assert.match(m, /Add runners/);
    assert.match(m, /View community page/);
    const requests = text((await owner.visit(`${manage}?tab=requests`)).html);
    assert.match(requests, /Tara Outsider/);
    assert.match(requests, /I run 10K every weekend/);
    const settings = text((await owner.visit(`${manage}?tab=settings`)).html);
    for (const section of ["Group info", "Privacy & permissions", "Member limit", "Delete community"]) assert.match(settings, new RegExp(section));
  });

  it("a plain member who opens the manage page is sent to the community page", async () => {
    const res = await member.visit(`/dashboard/communities/${COMMUNITY_IDS.owned}?tab=settings`);
    assert.equal(res.chain.at(-1), OWNED);
    assert.doesNotMatch(text(res.html), /Privacy & permissions/);
  });

  it("editing the group info sends only the changed fields", async () => {
    await owner.action(`/dashboard/communities/${COMMUNITY_IDS.owned}?tab=settings`, "updateCommunityAction", [COMMUNITY_IDS.owned, { name: "Rajgir Hill Runners" }]);
    const patch = community.calls.filter((c) => c.method === "PATCH").at(-1);
    assert.deepEqual(patch.body, { name: "Rajgir Hill Runners" });
    resetCommunities();
  });
});

describe("community page (member-facing)", () => {
  it("the owner sees About and Members, the stats, chat, share, and a link to manage it; no management tabs", async () => {
    const { status, html } = await owner.visit(OWNED);
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /About/);
    assert.match(t, /Members/);
    assert.doesNotMatch(t, /Privacy & permissions/);
    assert.match(t, /14 \/ 100/);
    assert.match(t, /Open group chat/);
    assert.match(t, /Share link/);
    assert.match(t, /You: Owner/);
    assert.match(t, /Manage community/);
    assert.match(html, new RegExp(`href="/dashboard/communities/${COMMUNITY_IDS.owned}"`));
  });

  it("the members tab is read-only here", async () => {
    const members = text((await owner.visit(`${OWNED}?tab=members`)).html);
    assert.ok(members.indexOf("Kiran Captain") < members.indexOf("Aarav Singh"), "owner first");
    assert.doesNotMatch(members, /Add runners/);
    assert.match(members, /manage the community/);
  });

  it("old manager-tab links redirect to the panel", async () => {
    const requests = await owner.visit(`${OWNED}?tab=requests`);
    assert.equal(requests.chain[1], `/dashboard/communities/${COMMUNITY_IDS.owned}?tab=requests`);
    assert.match(text(requests.html), /Tara Outsider/);
  });

  it("a member sees About and Members, no management, and can leave", async () => {
    const t = text((await member.visit(OWNED)).html);
    assert.match(t, /Leave community/);
    assert.match(t, /You: Member/);
    assert.doesNotMatch(t, /Manage community/);
    assert.doesNotMatch(t, /Requests/);
    assert.doesNotMatch(t, /Settings/);
  });

  it("shows where the group runs: the ground on the community page, Discover and the owner's settings", async () => {
    const { html } = await outsider.visit(OWNED);
    const t = text(html);
    assert.match(t, /Where we run/);
    assert.match(t, /Rajgir Sports Complex/);
    assert.match(t, /Near Venu Van gate/);
    assert.match(t, /Sun 6:00 AM/);
    assert.match(html, /href="https:\/\/maps\.app\.goo\.gl\/rajgir"[^>]*rel="noopener noreferrer nofollow"|rel="noopener noreferrer nofollow"[^>]*href="https:\/\/maps\.app\.goo\.gl\/rajgir"/);
    assert.doesNotMatch(t, /Edit ground/); // only the owner and admins get the edit link
    assert.match(text((await outsider.visit("/community")).html), /Rajgir Sports Complex, Rajgir/);
    const settings = text((await owner.visit(`/dashboard/communities/${COMMUNITY_IDS.owned}?tab=settings`)).html);
    assert.match(settings, /Where you run/);
    assert.match(settings, /Save ground/);
    assert.doesNotMatch(settings, /Add another ground/); // one ground per community
    const create = text((await owner.visit("/dashboard/communities/new")).html);
    assert.match(create, /Where you run/);
    assert.doesNotMatch(create, /Add another ground/);
  });

  it("an outsider can view a public community and ask to join, but a private one is not found", async () => {
    const t = text((await outsider.visit(OWNED)).html);
    assert.match(t, /Request to join/);
    assert.doesNotMatch(t, /Open group chat/);
    const hidden = await outsider.visit(`/community/${COMMUNITY_IDS.privateOther}`);
    assert.equal(hidden.status, 404);
    const junk = await outsider.visit("/community/not-a-uuid");
    assert.equal(junk.status, 404);
  });
});

