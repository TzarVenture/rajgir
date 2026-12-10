import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contentSecurityPolicy, securityHeaders } from "@/lib/securityHeaders";

const header = (list: { key: string; value: string }[], key: string) => list.find((h) => h.key === key)?.value;

describe("security headers", () => {
  it("forbid framing, sniffing and send HSTS", () => {
    const list = securityHeaders();
    assert.equal(header(list, "X-Frame-Options"), "DENY");
    assert.equal(header(list, "X-Content-Type-Options"), "nosniff");
    assert.match(header(list, "Strict-Transport-Security") ?? "", /max-age=\d+/);
    assert.ok(header(list, "Referrer-Policy"));
    assert.ok(header(list, "Permissions-Policy"));
  });

  it("ship the CSP as report-only until enforcement is switched on", () => {
    assert.ok(header(securityHeaders(), "Content-Security-Policy-Report-Only"));
    assert.equal(header(securityHeaders(), "Content-Security-Policy"), undefined);
    assert.ok(header(securityHeaders({ enforceCsp: true }), "Content-Security-Policy"));
  });

  it("allows the API, its chat socket, Supabase and Razorpay, and nothing frames the site", () => {
    const csp = contentSecurityPolicy({ apiUrl: "https://api.rajgirmarathon.com/api/v1", supabaseUrl: "https://abc.supabase.co" });
    const connect = csp.split("; ").find((d) => d.startsWith("connect-src")) ?? "";
    assert.ok(connect.includes("https://api.rajgirmarathon.com"));
    assert.ok(connect.includes("wss://api.rajgirmarathon.com"));
    assert.ok(connect.includes("https://abc.supabase.co"));
    assert.ok(csp.includes("frame-ancestors 'none'"));
    assert.ok(csp.includes("https://checkout.razorpay.com"));
    assert.ok(!csp.includes("'unsafe-eval'"), "no eval outside development");
    assert.ok(contentSecurityPolicy({ dev: true }).includes("'unsafe-eval'"));
  });

  it("ignores malformed URLs instead of writing them into the policy", () => {
    const csp = contentSecurityPolicy({ apiUrl: "not a url" });
    assert.ok(!csp.includes("not a url"));
  });
});
