import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodePendingRegistration, encodePendingRegistration } from "@/lib/auth/pendingCookie";

const account = { firstName: "Asha", lastName: "Runner", email: "asha@example.com", mobile: "9876543210", password: "correct-horse", createdAt: Date.now() };

describe("staged sign-up cookie", () => {
  it("round-trips without exposing the password", () => {
    const value = encodePendingRegistration(account);
    assert.match(value, /^[A-Za-z0-9_-]+$/);
    assert.ok(!Buffer.from(value, "base64url").toString("utf-8").includes("correct-horse"));
    assert.deepEqual(decodePendingRegistration(value), account);
  });

  it("rejects a changed, unencrypted or expired value", () => {
    const value = encodePendingRegistration(account);
    assert.equal(decodePendingRegistration(value.slice(0, -2) + (value.endsWith("AA") ? "BB" : "AA")), null);
    assert.equal(decodePendingRegistration(Buffer.from(JSON.stringify(account)).toString("base64url")), null);
    assert.equal(decodePendingRegistration(encodePendingRegistration({ ...account, createdAt: 0 })), null);
  });
});
