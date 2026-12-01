import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MEMBER_HOME, MEMBER_ROUTES, groupPortal, isMemberRouteActive, isStaffRole, portalItems, profileSettingsHref } from "@/lib/navigation/memberNav";

describe("member header routes", () => {
  it("has the five routes in the current header order, Races first and the default home", () => {
    assert.deepEqual(MEMBER_ROUTES.map((r) => r.label), ["Races", "Training", "Chat", "Community", "Results"]);
    assert.equal(MEMBER_HOME, "/races");
    assert.ok(MEMBER_ROUTES.some((r) => r.href === MEMBER_HOME));
  });

  it("uses unique, absolute hrefs", () => {
    const hrefs = MEMBER_ROUTES.map((r) => r.href);
    assert.equal(new Set(hrefs).size, hrefs.length);
    for (const h of hrefs) assert.match(h, /^\/[a-z-]+$/);
  });

  it("marks a route active on itself and its sub-pages only", () => {
    assert.equal(isMemberRouteActive("/races", "/races"), true);
    assert.equal(isMemberRouteActive("/community", "/community/clubs"), true);
    assert.equal(isMemberRouteActive("/races", "/races-extra"), false);
    assert.equal(isMemberRouteActive("/chat", "/"), false);
  });
});

describe("profile menu data", () => {
  it("gives staff the admin console and its settings page", () => {
    assert.equal(isStaffRole("ORGANIZER"), true);
    assert.equal(isStaffRole("RUNNER"), false);
    assert.equal(profileSettingsHref("SUPER_ADMIN"), "/admin/settings");
    assert.ok(portalItems("ORGANIZER").some((i) => i.href === "/admin/dashboard"));
  });

  it("gives every dashboard role its own portal links and a profile page", () => {
    for (const role of ["RUNNER", "VOLUNTEER", "INFLUENCER", "TEAM_CAPTAIN", "CORPORATE_MANAGER", "SCHOOL_COORDINATOR", "SPONSOR", "VENDOR", "TOURISM_PARTNER"]) {
      assert.ok(portalItems(role).length > 0, `${role} has portal links`);
      assert.match(profileSettingsHref(role), /^\/dashboard/, `${role} settings stay inside the dashboard`);
    }
    assert.equal(profileSettingsHref("RUNNER"), "/dashboard/runner/profile");
  });

  it("falls back safely for unknown or missing roles", () => {
    assert.deepEqual(portalItems(null), []);
    assert.equal(profileSettingsHref(undefined), "/dashboard");
  });

  it("groups portal links by section in order", () => {
    const groups = groupPortal(portalItems("RUNNER"));
    assert.ok(groups.length >= 1);
    assert.equal(groups.flatMap((g) => g.items).length, portalItems("RUNNER").length);
  });
});
