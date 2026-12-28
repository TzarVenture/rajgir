import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatMetres, mapsDirectionsUrl, mapsEmbedUrl, mapsViewUrl, parseCoordinate } from "@/lib/raceVenues";
import { ADMIN_NAV } from "@/lib/navigation/adminNav";
import { roleNavItems } from "@/lib/navigation/roleNav";

const stadium = { latitude: 25.0321, longitude: 85.4199 };

describe("race venue links", () => {
  it("builds Google Maps links from coordinates (matches the API's mapsUrl)", () => {
    assert.equal(mapsDirectionsUrl(stadium), "https://www.google.com/maps/dir/?api=1&destination=25.0321,85.4199");
    assert.equal(mapsViewUrl(stadium), "https://www.google.com/maps/search/?api=1&query=25.0321,85.4199");
    assert.match(mapsEmbedUrl(stadium), /^https:\/\/maps\.google\.com\/maps\?q=25\.0321,85\.4199&z=16&output=embed$/);
  });

  it("reads typed coordinates and refuses anything out of range", () => {
    assert.equal(parseCoordinate(" 25.0321 ", "latitude"), 25.0321);
    assert.equal(parseCoordinate("-85.4199", "longitude"), -85.4199);
    assert.equal(parseCoordinate("95", "latitude"), null);
    assert.equal(parseCoordinate("181", "longitude"), null);
    assert.equal(parseCoordinate("25,03", "latitude"), null);
    assert.equal(parseCoordinate("", "latitude"), null);
  });

  it("says distances in metres or kilometres", () => {
    assert.equal(formatMetres(240), "240 m");
    assert.equal(formatMetres(2380), "2.4 km");
    assert.equal(formatMetres(12_600), "13 km");
  });
});

describe("race day navigation", () => {
  it("gives each race job its own flat admin page in one Races group", () => {
    const races = ADMIN_NAV.filter((i) => i.group === "Races" && !i.hidden).map((i) => i.href);
    assert.deepEqual(races, ["/admin/events", "/admin/runner-arrivals"]);
    for (const href of races) assert.equal(href.split("/").length, 3, `${href} is not nested`);
  });

  it("gives runners a race-day check-in page", () => {
    assert.ok(roleNavItems("runner").some((i) => i.href === "/dashboard/runner/check-in"));
  });
});
