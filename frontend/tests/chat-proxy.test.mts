import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isSameOrigin, resolveChatCall } from "@/lib/chat/proxy";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const q = (s = "") => new URLSearchParams(s);

describe("chat proxy allow-list", () => {
  it("allows exactly the documented calls", () => {
    assert.deepEqual(resolveChatCall("POST", ["ticket"], q()), { method: "POST", endpoint: "chat/ticket" });
    assert.deepEqual(resolveChatCall("GET", ["channels"], q()), { method: "GET", endpoint: "chat/channels" });
    assert.deepEqual(resolveChatCall("GET", ["channels", ID, "messages"], q(`before=${ID}`)), {
      method: "GET",
      endpoint: `chat/channels/${ID}/messages?before=${ID}`,
    });
    assert.deepEqual(resolveChatCall("DELETE", ["messages", ID], q()), { method: "DELETE", endpoint: `chat/messages/${ID}` });
    assert.deepEqual(resolveChatCall("GET", ["people"], q("q=asha")), { method: "GET", endpoint: "chat/people?q=asha" });
    assert.deepEqual(resolveChatCall("GET", ["unread"], q()), { method: "GET", endpoint: "chat/unread" });
    assert.deepEqual(resolveChatCall("GET", ["blocks"], q()), { method: "GET", endpoint: "chat/blocks" });
    assert.deepEqual(resolveChatCall("POST", ["channels", ID, "clear"], q()), { method: "POST", endpoint: `chat/channels/${ID}/clear` });
    assert.deepEqual(resolveChatCall("POST", ["channels", ID, "report"], q()), { method: "POST", endpoint: `chat/channels/${ID}/report` });
  });

  it("refuses wrong methods, unknown paths, bad ids and path tricks", () => {
    assert.equal(resolveChatCall("GET", ["ticket"], q()), null);
    assert.equal(resolveChatCall("DELETE", ["channels"], q()), null);
    assert.equal(resolveChatCall("GET", ["channels", "not-a-uuid", "messages"], q()), null);
    assert.equal(resolveChatCall("GET", ["channels", ID, "messages"], q("before=../../admin")), null);
    assert.equal(resolveChatCall("GET", ["..", "admin", "users"], q()), null);
    assert.equal(resolveChatCall("GET", ["admin"], q()), null);
    // Moderation endpoints are never reachable through the member proxy.
    assert.equal(resolveChatCall("GET", ["admin", "chat-reports"], q()), null);
    assert.equal(resolveChatCall("GET", ["channels", ID, "report"], q()), null);
    assert.equal(resolveChatCall("GET", ["people"], q(`q=${"a".repeat(61)}`)), null);
  });

  it("drops query parameters that are not allow-listed", () => {
    assert.deepEqual(resolveChatCall("GET", ["channels"], q("role=ADMIN")), { method: "GET", endpoint: "chat/channels" });
  });

  it("isSameOrigin refuses another site's POST but allows same host or no Origin", () => {
    assert.equal(isSameOrigin("https://rajgirmarathon.com", "rajgirmarathon.com"), true);
    assert.equal(isSameOrigin("https://evil.example", "rajgirmarathon.com"), false);
    assert.equal(isSameOrigin(null, "rajgirmarathon.com"), true);
    assert.equal(isSameOrigin("not a url", "rajgirmarathon.com"), false);
  });
});
