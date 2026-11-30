import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEAD_ZONE, TOP_ZONE, nextMenuVisible } from "@/lib/headerScroll";

describe("header menu row visibility", () => {
  it("is always shown at the top of the page, even when scrolling down", () => {
    assert.equal(nextMenuVisible({ visible: false, y: 0, lastY: 0 }), true);
    assert.equal(nextMenuVisible({ visible: true, y: TOP_ZONE, lastY: 10 }), true);
  });

  it("treats overscroll (negative y) as the top", () => {
    assert.equal(nextMenuVisible({ visible: false, y: -30, lastY: 200 }), true);
  });

  it("hides when scrolling down past the top zone", () => {
    assert.equal(nextMenuVisible({ visible: true, y: 300, lastY: 200 }), false);
  });

  it("shows again on any upward scroll", () => {
    assert.equal(nextMenuVisible({ visible: false, y: 290, lastY: 300 }), true);
  });

  it("ignores tiny movements (dead zone) and keeps the current state", () => {
    assert.equal(nextMenuVisible({ visible: true, y: 300 + DEAD_ZONE - 1, lastY: 300 }), true);
    assert.equal(nextMenuVisible({ visible: false, y: 300 - (DEAD_ZONE - 1), lastY: 300 }), false);
  });

  it("never hides while a mega menu is open", () => {
    assert.equal(nextMenuVisible({ visible: true, y: 500, lastY: 300, menuOpen: true }), true);
    assert.equal(nextMenuVisible({ visible: true, y: 500, lastY: 300, menuOpen: false }), false);
  });
});
