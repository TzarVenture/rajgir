import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ApiStatus, ApiStatusFeed } from "@/lib/api";
import { connectTab } from "@/lib/connect/tabs";
import { portalNavForRole } from "@/lib/navigation/portalNav";
import { buildQueue, dropExpired, nextPerson, nextPosition, previousPerson, previousPosition, timeLeft, withSeen, without } from "@/lib/status/status";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const status = (id: string, seen = false, hoursLeft = 5): ApiStatus => ({
  id,
  kind: "TEXT",
  body: id,
  background: "red",
  mediaUrl: null,
  width: null,
  height: null,
  createdAt: new Date(NOW).toISOString(),
  expiresAt: new Date(NOW + hoursLeft * 3_600_000).toISOString(),
  editedAt: null,
  seen,
  viewCount: null,
});
const person = (id: string, statuses: ApiStatus[]) => ({ person: { id, name: id, avatarUrl: null }, statuses, hasUnseen: statuses.some((s) => !s.seen), latestAt: new Date(NOW).toISOString() });

describe("status viewer order", () => {
  const queue = buildQueue([person("a", [status("a1", true), status("a2")]), person("b", [status("b1", true), status("b2", true)]), person("c", [status("c1", true), status("c2", true), status("c3")])]);

  it("starts each person at their first unseen status, or at the beginning", () => {
    assert.deepEqual(queue.map((q) => q.start), [1, 0, 2]);
  });

  it("goes through a person, then on to the next, and ends", () => {
    let at = nextPosition(queue, { person: 0, item: 1 });
    assert.deepEqual(at, { person: 1, item: 0 });
    at = nextPosition(queue, at!);
    assert.deepEqual(at, { person: 1, item: 1 });
    at = nextPosition(queue, at!);
    assert.deepEqual(at, { person: 2, item: 2 });
    assert.equal(nextPosition(queue, at!), null);
    assert.equal(nextPerson(queue, { person: 2, item: 0 }), null);
  });

  it("goes back, and stays at the very beginning", () => {
    assert.deepEqual(previousPosition(queue, { person: 1, item: 0 }), { person: 0, item: 1 });
    assert.deepEqual(previousPosition(queue, { person: 0, item: 0 }), { person: 0, item: 0 });
    assert.deepEqual(previousPerson(queue, { person: 2, item: 1 }), { person: 1, item: 0 });
  });
});

describe("status list", () => {
  const feed: ApiStatusFeed = { mine: [status("m1"), status("m2", false, 0)], people: [person("a", [status("a1"), status("a2", true)]), person("b", [status("b1", false, -1)])] };

  it("drops what is past its 24 hours, and people with nothing left", () => {
    const live = dropExpired(feed, NOW);
    assert.deepEqual(live.mine.map((s) => s.id), ["m1"]);
    assert.deepEqual(live.people.map((p) => p.person.id), ["a"]);
  });

  it("clears the ring once everything is seen", () => {
    assert.equal(feed.people[0].hasUnseen, true);
    assert.equal(withSeen(feed, "a1").people[0].hasUnseen, false);
  });

  it("removes a status, and the person with their last one", () => {
    assert.deepEqual(without(feed, "b1").people.map((p) => p.person.id), ["a"]);
    assert.deepEqual(without(feed, "m1").mine.map((s) => s.id), ["m2"]);
    assert.equal(without(feed, "a1").people[0].hasUnseen, false);
  });

  it("says how long is left", () => {
    assert.equal(timeLeft(status("x", false, 5).expiresAt, NOW), "5h left");
    assert.equal(timeLeft(status("x", false, 0.5).expiresAt, NOW), "30m left");
    assert.equal(timeLeft(status("x", false, 0.001).expiresAt, NOW), "less than a minute left");
  });
});

describe("connect with runners", () => {
  const links = (role: string) => portalNavForRole(role).groups.flatMap((g) => g.items.map((i) => i.href));

  it("is in the sidebar of runners only, and status is not in the portal", () => {
    assert.ok(links("RUNNER").includes("/dashboard/runner/connect"));
    for (const role of ["VENDOR", "VOLUNTEER", "INFLUENCER", "SPONSOR", "TEAM_CAPTAIN"]) assert.ok(!links(role).some((h) => h.includes("connect")), role);
    assert.ok(!links("RUNNER").includes("/status"));
  });

  it("opens the tab a notification links to, and Discover for anything else", () => {
    assert.equal(connectTab("requests"), "requests");
    assert.equal(connectTab("nope"), "discover");
    assert.equal(connectTab(undefined), "discover");
  });
});
