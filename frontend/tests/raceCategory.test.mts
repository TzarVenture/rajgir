import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categoryOps, firstStartTime, parseDistanceKm, runnerRaceDetails, sortCategories, toRaceCategoryView } from "@/lib/raceCategory";

const row = (distance: string, extra: Partial<Parameters<typeof toRaceCategoryView>[0]> = {}) => ({
  id: distance,
  distance,
  title: `${distance} run`,
  fee: 500,
  minAge: 10,
  startTime: "06:00",
  cutoffMinutes: 120,
  capacity: 100,
  isTimed: true,
  isActive: true,
  spotsLeft: 100,
  ...extra,
});

describe("race categories come from the database row", () => {
  it("parses distance labels, with the official marathon and half distances", () => {
    assert.equal(parseDistanceKm("42.2 KM"), 42.195);
    assert.equal(parseDistanceKm("21.1 KM"), 21.0975);
    assert.equal(parseDistanceKm("35 KM"), 35);
    assert.equal(parseDistanceKm("2 KM"), 2);
    assert.equal(parseDistanceKm("garbage"), 0);
  });

  it("keeps the original timing mats for the original races", () => {
    const labels = (d: string, timed = true) => categoryOps({ distance: d, startTime: "06:00", cutoffMinutes: 60, isTimed: timed }).checkpoints.map((c) => c.label);
    assert.deepEqual(labels("42.2 KM"), ["5K", "10K", "15K", "Half", "25K", "30K", "35K", "40K", "Finish"]);
    assert.deepEqual(labels("21.1 KM"), ["5K", "10K", "15K", "Finish"]);
    assert.deepEqual(labels("10 KM"), ["5K", "Finish"]);
    assert.deepEqual(labels("5 KM", false), []);
  });

  it("gives an admin-created distance its own mats, bib colour and plan", () => {
    const ops = categoryOps({ distance: "35 KM", startTime: "05:30", cutoffMinutes: 300, isTimed: true });
    assert.equal(ops.distanceKm, 35);
    assert.equal(ops.checkpoints.at(-1)?.km, 35);
    assert.ok(ops.checkpoints.every((c) => c.km <= 35));
    assert.match(ops.bibColor, /^#[0-9A-F]{6}$/i);
    assert.ok(ops.planWeeks >= 12);
    assert.equal(ops.startTime, "05:30", "start time is the stored one");
    assert.equal(ops.cutoffMinutes, 300, "cut-off is the stored one");
  });

  it("uses the stored facts and marks sold-out categories", () => {
    const v = toRaceCategoryView(row("10 KM", { fee: 900, minAge: 14, spotsLeft: 0 }));
    assert.equal(v.fee, 900);
    assert.equal(v.minAge, 14);
    assert.equal(v.soldOut, true);
    assert.equal(toRaceCategoryView(row("10 KM", { spotsLeft: 3 })).soldOut, false);
  });

  it("sorts longest first and finds the first gun time", () => {
    const sorted = sortCategories([row("5 KM"), row("42.2 KM"), row("35 KM")]).map((c) => c.distance);
    assert.deepEqual(sorted, ["42.2 KM", "35 KM", "5 KM"]);
    assert.equal(firstStartTime([{ startTime: "07:30" }, { startTime: "05:00" }, { startTime: "bad" }]), "05:00");
    assert.equal(firstStartTime([]), undefined);
  });

  it("a runner's details come from their stored category, never another race", () => {
    const mine = runnerRaceDetails({ distance: "35 KM", raceCategory: { distance: "35 KM", startTime: "05:30", cutoffMinutes: 300, isTimed: true } });
    assert.equal(mine.ops.startTime, "05:30");
    assert.equal(mine.confirmed, true);
    const unknown = runnerRaceDetails({ distance: "35 KM" });
    assert.equal(unknown.confirmed, false);
    assert.equal(unknown.ops.distance, "35 KM");
  });
});
