import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePoint, toCsv } from "@/lib/attendance";

describe("ground coordinates", () => {
  const point = { latitude: 25.0283, longitude: 85.4214 };

  it("reads pasted coordinates and full Google Maps links", () => {
    assert.deepEqual(parsePoint("25.0283, 85.4214"), point);
    assert.deepEqual(parsePoint("https://www.google.com/maps/@25.0283,85.4214,17z"), point);
    assert.deepEqual(parsePoint("https://www.google.com/maps/search/?api=1&query=25.0283,85.4214"), point);
    // The pin wins over the middle of the screen.
    assert.deepEqual(parsePoint("https://www.google.com/maps/place/X/@25.1,85.5,17z/data=!3d25.0283!4d85.4214"), point);
  });

  it("gives nothing for short links, words or impossible numbers", () => {
    assert.equal(parsePoint("https://maps.app.goo.gl/abc123"), null);
    assert.equal(parsePoint("Rajgir ground"), null);
    assert.equal(parsePoint("125.0, 85.0"), null);
  });
});

describe("attendance CSV", () => {
  it("quotes commas and defuses formulas", () => {
    assert.equal(toCsv([["=1+1", 'Kumar, "R"', 3]]), `'=1+1,"Kumar, ""R""",3`);
  });
});
