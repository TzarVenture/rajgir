import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EVENT, mergeEventInfo } from "@/lib/event";

describe("event details", () => {
  it("keeps the built-in values when nothing is published", () => {
    const info = mergeEventInfo(null);
    assert.equal(info.name, EVENT.name);
    assert.equal(info.expo.venue, EVENT.expo.venue);
    assert.deepEqual(info.expo.days, EVENT.expo.days.map((d) => ({ date: d.date, hours: d.hours })));
  });

  it("uses published values one by one", () => {
    const info = mergeEventInfo({ name: null, raceDate: null, expo: { venue: "Town Hall", days: [{ date: null, hours: "9 AM - 5 PM" }] } });
    assert.equal(info.name, EVENT.name);
    assert.equal(info.expo.venue, "Town Hall");
    assert.deepEqual(info.expo.days[0], { date: EVENT.expo.days[0].date, hours: "9 AM - 5 PM" });
    assert.equal(info.expo.days.length, EVENT.expo.days.length);
  });
});
