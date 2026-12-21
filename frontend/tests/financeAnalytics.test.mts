import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparisonCaption, describeRange, parseAnalyticsRange, rangeHref } from "@/lib/admin/analyticsRange";
import { countCompact, inr, inrCompact, niceScale } from "@/components/admin/finance/format";

describe("analytics range in the URL", () => {
  it("reads presets and custom ranges", () => {
    assert.deepEqual(parseAnalyticsRange({ range: "30d" }), { range: "30d" });
    assert.deepEqual(parseAnalyticsRange({ from: "2026-11-01", to: "2026-11-30" }), { from: "2026-11-01", to: "2026-11-30" });
    assert.deepEqual(parseAnalyticsRange({ range: ["90d", "7d"] }), { range: "90d" }, "repeated params use the first");
  });

  it("falls back to the default for anything broken, instead of failing the page", () => {
    assert.deepEqual(parseAnalyticsRange(undefined), {});
    assert.deepEqual(parseAnalyticsRange({ range: "12m" }), {}, "the default range needs no parameter");
    assert.deepEqual(parseAnalyticsRange({ range: "5y" }), {});
    assert.deepEqual(parseAnalyticsRange({ from: "2026-11-01" }), {}, "half a custom range");
    assert.deepEqual(parseAnalyticsRange({ from: "2026-11-30", to: "2026-11-01" }), {}, "reversed");
    assert.deepEqual(parseAnalyticsRange({ from: "2026-02-30", to: "2026-03-01" }), {}, "not a real date");
    assert.deepEqual(parseAnalyticsRange({ from: "2026-11-01'--", to: "2026-11-30" }), {});
  });

  it("builds links that keep the URL clean", () => {
    assert.equal(rangeHref("/admin/revenue", { range: "30d" }), "/admin/revenue?range=30d");
    assert.equal(rangeHref("/admin/revenue", { range: "12m" }), "/admin/revenue");
    assert.equal(rangeHref("/admin/revenue", { from: "2026-11-01", to: "2026-11-30" }), "/admin/revenue?from=2026-11-01&to=2026-11-30");
  });

  it("describes the loaded range for people", () => {
    const range = { key: "30d" as const, from: "2026-11-23", to: "2026-12-22", days: 30, timeZone: "Asia/Kolkata", previous: { from: "2026-10-24", to: "2026-11-22" } };
    assert.equal(describeRange(range), "Last 30 days (23 Nov 2026 – 22 Dec 2026)");
    assert.equal(comparisonCaption(range), "vs previous 30 days");
    assert.equal(describeRange({ ...range, key: "custom" }), "23 Nov 2026 – 22 Dec 2026");
    assert.equal(comparisonCaption({ ...range, key: "all", previous: null }), "for comparison");
  });
});

describe("finance number formats", () => {
  it("uses Indian grouping and units", () => {
    assert.equal(inr(123456), "₹1,23,456");
    assert.equal(inrCompact(950), "₹950");
    assert.equal(inrCompact(12_500), "₹12.5K");
    assert.equal(inrCompact(420_000), "₹4.2L");
    assert.equal(inrCompact(13_000_000), "₹1.3Cr");
    assert.equal(countCompact(950), "950");
    assert.equal(countCompact(12_500), "12.5K");
  });

  it("chart axes round to clean steps", () => {
    assert.deepEqual(niceScale(9_300, false), { top: 10_000, step: 2_500 });
    assert.deepEqual(niceScale(3, true), { top: 3, step: 1 });
    assert.deepEqual(niceScale(0, true), { top: 4, step: 1 });
  });
});
