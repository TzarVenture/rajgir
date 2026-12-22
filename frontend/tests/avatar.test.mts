import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasName, initialsOf, softToneFor, usablePhotoUrl } from "@/lib/profile/initials";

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

describe("avatar placeholders", () => {
  it("knows when there is a real name (otherwise a plain person shape is shown, not a letter)", () => {
    assert.equal(hasName("Sam Runner"), true);
    assert.equal(hasName("  "), false);
    assert.equal(hasName(""), false);
    assert.equal(hasName(null), false);
    assert.equal(hasName(undefined), false);
  });

  it("gives the same person the same colour everywhere, whatever the case or spacing of the name", () => {
    assert.deepEqual(softToneFor("Sam Runner"), softToneFor("  sam   RUNNER "));
    const tone = softToneFor("Asha Verma");
    assert.match(tone.background, /^#[0-9A-F]{6}$/i);
    assert.match(tone.color, /^#[0-9A-F]{6}$/i);
    assert.doesNotThrow(() => softToneFor(null));
    assert.doesNotThrow(() => softToneFor(""));
  });

  it("accepts a local photo address while developing, but still never plain http elsewhere or script addresses", () => {
    assert.equal(usablePhotoUrl("http://localhost:9000/avatars/a.jpg"), "http://localhost:9000/avatars/a.jpg");
    assert.equal(usablePhotoUrl("http://127.0.0.1/a.jpg"), "http://127.0.0.1/a.jpg");
    assert.equal(usablePhotoUrl("http://localhost.evil.example/a.jpg"), null);
    assert.equal(usablePhotoUrl("JavaScript:alert(1)"), null);
  });
});
