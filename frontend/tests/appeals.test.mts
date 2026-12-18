import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { communityLimitRows, isAppealKind, memberLimitRows, profileRows, runnerLimitRows, sortAppeals } from "@/lib/admin/appeals";

const contact = { firstName: "Asha", lastName: "Rao", fullName: "Asha Rao", email: "asha@example.com", phone: null };

describe("admin appeals", () => {
  it("knows its queues", () => {
    assert.equal(isAppealKind("community-limit"), true);
    assert.equal(isAppealKind("dashboard"), false);
    assert.equal(isAppealKind(undefined), false);
  });

  it("turns school and company applications into profile rows with their decision target", () => {
    const rows = profileRows({
      schools: [{ id: "s1", status: "pending", schoolName: "Nalanda School", city: "Patna", estimatedStudents: 120, submittedAt: "2026-12-01T00:00:00Z", contact }],
      corporates: [{ id: "c1", status: "approved", companyName: "Bihar Steel", gstin: "", submittedAt: "2026-12-02T00:00:00Z", contact }],
      sponsors: [],
      vendors: [],
      tourism: [],
    });
    assert.deepEqual(rows.map((r) => [r.title, r.applicant, r.status]), [["Nalanda School", "School", "PENDING"], ["Bihar Steel", "Company", "APPROVED"]]);
    assert.deepEqual(rows[0].target, { kind: "profile", type: "school", id: "s1" });
    assert.deepEqual(rows[0].details, [["City", "Patna"], ["Expected students", "120"]]); // empty values are left out
  });

  it("limit appeals carry the current and asked numbers and a valid approval range", () => {
    const [runner] = runnerLimitRows([
      { type: "team", id: "t1", organizationName: "Road Runners", contact, currentQuota: 50, requestedQuota: 80, reason: "Club grew", status: "PENDING", submittedAt: null },
    ]);
    assert.deepEqual([runner.current, runner.requested, runner.amount], [50, 80, { min: 51, max: 100000 }]);

    const [community] = communityLimitRows([
      {
        userId: "u1", organisation: "Road Runners", owner: { id: "u1", name: "Chitra", email: "c@example.com", role: "TEAM_CAPTAIN" }, max: 5, used: 5,
        appeal: { status: "PENDING", requested: 8, reason: "Squads", submittedAt: null, decidedAt: null, note: null },
      },
    ]);
    assert.deepEqual([community.applicant, community.current, community.used, community.amount, community.allowsNote], ["Team", 5, 5, { min: 6, max: 50 }, true]);
    assert.deepEqual(community.target, { kind: "community-limit", userId: "u1" });

    const rows = memberLimitRows([
      {
        id: "k1", name: "Night Runners", clubName: "Road Runners", city: "Patna", groundName: null, visibility: "PRIVATE", memberCount: 100, maxMembers: 100,
        owner: { id: "u1", name: "Chitra", email: "c@example.com", role: "TEAM_CAPTAIN" }, frozenAt: null, frozenReason: null, deletedAt: null, createdAt: "2026-12-01T00:00:00Z",
        limitAppeal: { status: "NONE", requested: null, reason: null, submittedAt: null, decidedAt: null },
      },
    ]);
    assert.equal(rows.length, 0, "communities that never asked are not appeals");
  });

  it("lists open items oldest first, then decided ones newest first", () => {
    const base = runnerLimitRows([
      { type: "team", id: "a", organizationName: "A", contact, currentQuota: 50, requestedQuota: 60, reason: null, status: "APPROVED", submittedAt: "2026-12-01T00:00:00Z" },
      { type: "team", id: "b", organizationName: "B", contact, currentQuota: 50, requestedQuota: 60, reason: null, status: "PENDING", submittedAt: "2026-12-05T00:00:00Z" },
      { type: "team", id: "c", organizationName: "C", contact, currentQuota: 50, requestedQuota: 60, reason: null, status: "PENDING", submittedAt: "2026-12-02T00:00:00Z" },
      { type: "team", id: "d", organizationName: "D", contact, currentQuota: 50, requestedQuota: 60, reason: null, status: "REJECTED", submittedAt: "2026-12-04T00:00:00Z" },
    ]);
    assert.deepEqual(sortAppeals(base).map((r) => r.title), ["C", "B", "D", "A"]);
  });
});
