import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GROUP_ORDER, POPULAR_SEARCHES, buildSearchIndex, orderResults, searchEntries, stepIndex } from "@/lib/navigation/search";

describe("inline search ordering", () => {
  it("shows results grouped in the documented order", () => {
    const index = buildSearchIndex(null);
    const ordered = orderResults(searchEntries(index, "tourism"));
    assert.ok(ordered.length > 0);
    const groupRank = (g: string) => GROUP_ORDER.indexOf(g as (typeof GROUP_ORDER)[number]);
    for (let i = 1; i < ordered.length; i++) {
      assert.ok(groupRank(ordered[i].group) >= groupRank(ordered[i - 1].group), "groups must not interleave");
    }
  });

  it("keeps every result exactly once", () => {
    const index = buildSearchIndex(null);
    const results = searchEntries(index, "register");
    assert.equal(orderResults(results).length, results.length);
  });

  it("returns nothing for an empty or unmatched query (the panel then shows Popular or the empty state)", () => {
    const index = buildSearchIndex(null);
    assert.deepEqual(searchEntries(index, "   "), []);
    assert.deepEqual(searchEntries(index, "zzzzqqqq"), []);
  });

  it("popular shortcuts all point at real paths", () => {
    assert.ok(POPULAR_SEARCHES.length >= 4);
    for (const p of POPULAR_SEARCHES) assert.match(p.href, /^\//);
  });
});

describe("highlight stepping", () => {
  it("wraps around in both directions", () => {
    assert.equal(stepIndex(0, 1, 3), 1);
    assert.equal(stepIndex(2, 1, 3), 0);
    assert.equal(stepIndex(0, -1, 3), 2);
  });

  it("is safe with no items", () => {
    assert.equal(stepIndex(0, 1, 0), 0);
    assert.equal(stepIndex(5, -1, 0), 0);
  });
});
