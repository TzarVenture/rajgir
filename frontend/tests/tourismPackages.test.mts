import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BOOKING_STATUS, PACKAGE_STATUS, addDay, bookingDates, estimatePrice, formatDay, formatInr, kindLabel, nightsBetween } from "@/lib/tourismPackages";

const stay = {
  kind: "STAY" as const,
  priceInr: 3000,
  runnerDiscountPct: 10,
  durationNights: 0,
  minNights: 1,
  maxNights: 3,
  maxGuestsPerUnit: 2,
  availableFrom: "2027-11-18",
  availableTo: "2027-11-22",
};

describe("tourism price preview (mirrors the API's quoteBooking)", () => {
  it("prices a stay per room per night, with the runner discount", () => {
    const q = estimatePrice(stay, { startDate: "2027-11-19", endDate: "2027-11-21", units: 2, guests: 3 }, { runnerDiscount: true });
    assert.equal(q.problem, null);
    assert.equal(q.nights, 2);
    assert.equal(q.subtotal, 12000);
    assert.equal(q.discount, 1200);
    assert.equal(q.total, 10800);
  });

  it("gives no discount to non-runners", () => {
    const q = estimatePrice(stay, { startDate: "2027-11-19", endDate: "2027-11-20", units: 1 });
    assert.equal(q.discount, 0);
    assert.equal(q.total, 3000);
  });

  it("rejects stays that break the night limits, room occupancy or the availability window", () => {
    assert.match(estimatePrice(stay, { startDate: "2027-11-19", endDate: "2027-11-19", units: 1 }).problem ?? "", /check-out/);
    assert.match(estimatePrice(stay, { startDate: "2027-11-18", endDate: "2027-11-22", units: 1 }).problem ?? "", /Maximum stay is 3 nights/);
    assert.match(estimatePrice(stay, { startDate: "2027-11-19", endDate: "2027-11-20", units: 1, guests: 3 }).problem ?? "", /sleep at most 2/);
    // The last night is the 22nd, so checking out on the 23rd is allowed; the 21st→24th is not.
    assert.equal(estimatePrice(stay, { startDate: "2027-11-21", endDate: "2027-11-23", units: 1 }).problem, null);
    assert.match(estimatePrice(stay, { startDate: "2027-11-21", endDate: "2027-11-24", units: 1 }).problem ?? "", /Available/);
  });

  it("prices a package per person for its fixed nights and checks its last night", () => {
    const pkg = { ...stay, kind: "PACKAGE" as const, priceInr: 8000, durationNights: 2 };
    const ok = estimatePrice(pkg, { startDate: "2027-11-20", units: 2 });
    assert.equal(ok.problem, null);
    assert.equal(ok.nights, 2);
    assert.equal(ok.total, 16000);
    assert.match(estimatePrice(pkg, { startDate: "2027-11-22", units: 1 }).problem ?? "", /Available/);
  });

  it("prices transport and tours per seat for one date", () => {
    const tour = { ...stay, kind: "TOUR" as const, priceInr: 500 };
    const q = estimatePrice(tour, { startDate: "2027-11-22", units: 4 });
    assert.equal(q.problem, null);
    assert.equal(q.total, 2000);
    assert.match(estimatePrice(tour, { startDate: "", units: 1 }).problem ?? "", /Choose a date/);
  });
});

describe("tourism formatting", () => {
  it("formats calendar days without shifting them by time zone", () => {
    assert.match(formatDay("2027-11-20"), /20 Nov,? 2027/);
    assert.equal(formatDay("not-a-date"), "not-a-date");
    assert.equal(addDay("2027-12-31", 1), "2028-01-01");
    assert.equal(nightsBetween("2027-11-19", "2027-11-21"), 2);
  });

  it("formats rupees in the Indian style", () => {
    assert.equal(formatInr(125000), "₹1,25,000");
  });

  it("describes booking dates per kind", () => {
    assert.match(bookingDates({ kind: "STAY", startDate: "2027-11-19", endDate: "2027-11-21", nights: 2 }), /2 nights/);
    assert.doesNotMatch(bookingDates({ kind: "TOUR", startDate: "2027-11-19", endDate: "2027-11-20", nights: 0 }), /→/);
  });

  it("has a label for every kind and status", () => {
    for (const k of ["STAY", "PACKAGE", "TRANSPORT", "TOUR"]) assert.notEqual(kindLabel(k), k);
    assert.equal(Object.keys(PACKAGE_STATUS).length, 5);
    assert.equal(Object.keys(BOOKING_STATUS).length, 8);
  });
});
