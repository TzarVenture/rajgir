import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PREVIEW_MAX_FAILURES,
  PREVIEW_WINDOW_MS,
  clearPreviewFailures,
  isPreviewLimited,
  previewClientKey,
  recordPreviewFailure,
} from "@/lib/previewLimiter";

describe("preview password limiter", () => {
  it("keys on the proxy-appended IP, not the address the client claims", () => {
    const headers: Record<string, string> = { "x-forwarded-for": "1.2.3.4, 203.0.113.9" };
    assert.equal(previewClientKey((n) => headers[n]), "203.0.113.9");
  });

  it("blocks after the maximum failures and forgets them after the window", () => {
    const key = "198.51.100.1";
    const t0 = 1_000_000;
    for (let i = 0; i < PREVIEW_MAX_FAILURES; i++) recordPreviewFailure(key, t0);
    assert.equal(isPreviewLimited(key, t0 + 1), true);
    assert.equal(isPreviewLimited(key, t0 + PREVIEW_WINDOW_MS + 1), false);
  });

  it("a correct password clears the counter", () => {
    const key = "198.51.100.2";
    for (let i = 0; i < PREVIEW_MAX_FAILURES - 1; i++) recordPreviewFailure(key);
    clearPreviewFailures(key);
    recordPreviewFailure(key);
    assert.equal(isPreviewLimited(key), false);
  });
});
