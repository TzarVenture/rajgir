import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { initialsOf, usablePhotoUrl } from "@/lib/profile/initials";

describe("avatar fallbacks (a missing photo must never break the page)", () => {
  it("makes initials from a name, and never an empty circle", () => {
    assert.equal(initialsOf("Sam Runner"), "SR");
    assert.equal(initialsOf("  sam   runner  jones "), "SR");
    assert.equal(initialsOf("Asha"), "A");
    assert.equal(initialsOf("Asha Verma", 1), "A");
    assert.equal(initialsOf(""), "U");
    assert.equal(initialsOf(null), "U");
    assert.equal(initialsOf(undefined), "U");
    assert.equal(initialsOf("   "), "U");
  });

  it("uses a photo address only when it is https or same-site; anything else means initials", () => {
    assert.equal(usablePhotoUrl("https://cdn.rajgir.org/avatars/u/a.jpg"), "https://cdn.rajgir.org/avatars/u/a.jpg");
    assert.equal(usablePhotoUrl("/uploads/a.jpg"), "/uploads/a.jpg");
    assert.equal(usablePhotoUrl("blob:http://localhost:3000/1234-abcd"), "blob:http://localhost:3000/1234-abcd");
    assert.equal(usablePhotoUrl(null), null);
    assert.equal(usablePhotoUrl(undefined), null);
    assert.equal(usablePhotoUrl(""), null);
    assert.equal(usablePhotoUrl("javascript:alert(1)"), null);
    assert.equal(usablePhotoUrl("data:image/svg+xml;base64,AAAA"), null);
    assert.equal(usablePhotoUrl("http://insecure.example/a.jpg"), null);
  });
});
