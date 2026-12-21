import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FILTERS, filterPackages, matchesText, overlapsRange, ratingLine, stars, toCsv } from "@/lib/tourismPackages";
import { fitZoom } from "@/lib/tourismMap";

type Row = Parameters<typeof filterPackages>[0][number];

const row = (over: Partial<Row> & { distanceKm?: number | null; partnerAmenities?: string[] } = {}): Row => {
  const { distanceKm = 2, partnerAmenities = [], ...rest } = over;
  return {
    kind: "STAY",
    priceInr: 3000,
    availableFrom: "2027-11-18",
    availableTo: "2027-11-23",
    amenities: [],
    featured: false,
    rating: { average: null, count: 0 },
    partner: { distanceKm, amenities: partnerAmenities },
    ...rest,
  } as Row;
};

describe("public tourism filters", () => {
  const rows = [
    row({ priceInr: 5000, distanceKm: 1, amenities: ["AC"], rating: { average: 4.5, count: 4 } }),
    row({ priceInr: 2000, distanceKm: 8, partnerAmenities: ["AC", "WIFI"], featured: true }),
    row({ kind: "TOUR", priceInr: 900, distanceKm: null, availableFrom: "2027-11-20", availableTo: "2027-11-20" }),
  ];

  it("filters by type, price, distance, date and amenities (room or property)", () => {
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, kind: "STAY" }).length, 2);
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, maxPrice: 3000 }).length, 2);
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, maxDistanceKm: 5 }).length, 1, "no pin = excluded from a distance filter");
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, date: "2027-11-19" }).length, 2);
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, amenities: ["AC"] }).length, 2);
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, amenities: ["AC", "WIFI"] }).length, 1);
  });

  it("sorts by price, distance (no pin last), rating and featured first", () => {
    assert.deepEqual(filterPackages(rows, { ...DEFAULT_FILTERS, sort: "price-asc" }).map((r) => r.priceInr), [900, 2000, 5000]);
    assert.deepEqual(filterPackages(rows, { ...DEFAULT_FILTERS, sort: "price-desc" }).map((r) => r.priceInr), [5000, 2000, 900]);
    assert.deepEqual(filterPackages(rows, { ...DEFAULT_FILTERS, sort: "distance" }).map((r) => r.partner.distanceKm), [1, 8, null]);
    assert.equal(filterPackages(rows, { ...DEFAULT_FILTERS, sort: "rating" })[0].priceInr, 5000);
    assert.equal(filterPackages(rows, DEFAULT_FILTERS)[0].featured, true);
  });

  it("formats ratings", () => {
    assert.equal(ratingLine({ average: 4.25, count: 3 }), "4.3 ★ (3)");
    assert.equal(ratingLine({ average: null, count: 0 }), "");
    assert.equal(stars(4), "★★★★☆");
  });
});

describe("admin lists", () => {
  it("CSV quotes cells and defuses spreadsheet formulas", () => {
    const csv = toCsv(["a", "b"], [["=SUM(A1)", 'say "hi"'], [null, 5]]);
    assert.equal(csv, '"a","b"\r\n"\'=SUM(A1)","say ""hi"""\r\n"","5"');
  });

  it("search and date-range helpers", () => {
    assert.equal(matchesText("ratna", "Hotel Ratna", null), true);
    assert.equal(matchesText("", "x"), true);
    assert.equal(matchesText("zzz", "Hotel Ratna"), false);
    assert.equal(overlapsRange("2027-11-18", "2027-11-20", "2027-11-19", ""), true);
    assert.equal(overlapsRange("2027-11-18", "2027-11-20", "2027-11-21", ""), false);
    assert.equal(overlapsRange("2027-11-18", "2027-11-20", "", "2027-11-17"), false);
  });
});

describe("map", () => {
  it("zooms in for close pins and out for distant ones", () => {
    const near = fitZoom([{ latitude: 25.03, longitude: 85.42 }, { latitude: 25.031, longitude: 85.421 }], 720, 360);
    const far = fitZoom([{ latitude: 25.03, longitude: 85.42 }, { latitude: 25.13, longitude: 85.62 }], 720, 360);
    assert.equal(near, 15);
    assert.ok(far < near && far >= 10);
  });
});
