import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

describe("feed error messages", () => {
  console.error = () => {};

  it("never shows technical text", () => {
    for (const res of [
      { statusCode: 404, error: "Cannot GET /api/v1/feed" },
      { statusCode: 500, error: "Internal server error" },
      { statusCode: 502, error: "Request failed with status 502" },
      { statusCode: 400, error: "property filter should not exist" },
      { error: "fetch failed" },
      {},
    ]) {
      assert.equal(feedError(res, FEED_ERRORS.feed), FEED_ERRORS.feed, res.error);
    }
  });

  it("keeps the reasons a member can act on", () => {
    for (const res of [
      { statusCode: 413, error: "The photo must be 15 MB or smaller." },
      { statusCode: 404, error: "This post is no longer available." },
      { statusCode: 400, error: "You cannot report your own post." },
    ]) {
      assert.equal(feedError(res), res.error);
    }
  });

  it("words rate limits and ended sessions itself", () => {
    assert.equal(feedError({ statusCode: 429, error: "ThrottlerException: Too Many Requests" }), FEED_ERRORS.tooFast);
    assert.equal(feedError({ statusCode: 401, error: "Authentication required" }), FEED_ERRORS.signedOut);
  });
});
