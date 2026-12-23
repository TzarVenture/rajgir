import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registrationPhaseOf, toRaceCategoryView } from "@/lib/raceCategory";

/** Which situation the runner registration form is in (open, opens soon, closed, event over, nothing announced). */

const NOW = Date.parse("2027-03-01T12:00:00+05:30");
const RACE_DAY = "2027-11-21";
const BEFORE = "2027-02-01T00:00:00+05:30";
const AFTER = "2027-04-01T00:00:00+05:30";

const view = (extra: Partial<Parameters<typeof toRaceCategoryView>[0]> = {}) =>
  toRaceCategoryView(
    { id: "10 KM", distance: "10 KM", title: "10K run", fee: 500, minAge: 10, startTime: "06:00", cutoffMinutes: 120, capacity: 100, isTimed: true, isActive: true, spotsLeft: 100, ...extra },
    { now: NOW },
  );

describe("registration phase", () => {
  it("is OPEN when any race can be booked", () => {
    const res = registrationPhaseOf([view({ registrationOpensAt: AFTER }), view({ id: "5 KM", distance: "5 KM" })], RACE_DAY, NOW);
    assert.equal(res.phase, "OPEN");
  });

  it("is OPENS_SOON when every race opens later, and gives the earliest opening", () => {
    const res = registrationPhaseOf(
      [view({ registrationOpensAt: "2027-05-01T00:00:00+05:30" }), view({ id: "5 KM", distance: "5 KM", registrationOpensAt: AFTER })],
      RACE_DAY,
      NOW,
    );
    assert.equal(res.phase, "OPENS_SOON");
    assert.equal(res.opensAt, AFTER);
  });

  it("is CLOSED when races are past their window or full", () => {
    assert.equal(registrationPhaseOf([view({ registrationClosesAt: BEFORE })], RACE_DAY, NOW).phase, "CLOSED");
    assert.equal(registrationPhaseOf([view({ spotsLeft: 0 })], RACE_DAY, NOW).phase, "CLOSED");
  });

  it("is NONE with no races, and ENDED once race day has passed (even if a race still looks open)", () => {
    assert.equal(registrationPhaseOf([], RACE_DAY, NOW).phase, "NONE");
    const afterRace = Date.parse("2027-11-22T09:00:00+05:30");
    assert.equal(registrationPhaseOf([view()], RACE_DAY, afterRace).phase, "ENDED");
    assert.equal(registrationPhaseOf([view()], RACE_DAY, Date.parse("2027-11-21T20:00:00+05:30")).phase, "OPEN", "still race day, India time");
  });
});
