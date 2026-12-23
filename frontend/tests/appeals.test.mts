import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  APPEAL_KINDS,
  appealsCsv,
  communityLimitRows,
  isAppealKind,
  isOpenAppeal,
  isOverdue,
  lateEntryRows,
  memberLimitRows,
  profileRows,
  runnerLimitRows,
  sortAppeals,
  sponsorOfferRows,
  volunteerAppealRows,
  waitingDays,
} from "@/lib/admin/appeals";
import { ADMIN_NAV } from "@/lib/navigation";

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

describe("appeals: where each one came from", () => {
  const volunteer = (over: Record<string, unknown> = {}) => ({
    id: "v1",
    userId: "u1",
    fullName: "Ravi Kumar",
    email: "ravi@example.com",
    phone: "9876543210",
    rolePreference: "Water station",
    status: "pending",
    reappealCount: 2,
    reappealReason: "I can attend both days now.",
    reappealedAt: "2026-12-20T00:00:00Z",
    rejectedAt: "2026-12-18T00:00:00Z",
    rejectionNote: "Roles were full.",
    firstSubmittedAt: "2026-12-01T00:00:00Z",
    ...over,
  });
  const offer = (over: Record<string, unknown> = {}) => ({
    id: "11111111-1111-4111-8111-111111111111",
    sponsorId: "sp1",
    title: "Hydration partner",
    offerCategory: "Beverage",
    description: "Drinks at every water station.",
    estimatedValue: "5 lakh",
    status: "PENDING",
    adminNote: null,
    reviewedAt: null,
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-12T00:00:00Z",
    brandName: "FizzCo",
    tierInterest: "Gold",
    contact: { fullName: "Meera", email: "meera@fizz.example", phone: null },
    ...over,
  });

  it("every row names its portal, the screen it was sent from and where its record lives", () => {
    const rows = [
      ...profileRows({ schools: [{ id: "s1", status: "pending", schoolName: "Nalanda School", contact }], corporates: [], sponsors: [], vendors: [], tourism: [] }),
      ...runnerLimitRows([{ type: "corporate", id: "c1", organizationName: "Bihar Steel", contact, currentQuota: 50, requestedQuota: 80, reason: "More staff", status: "PENDING", submittedAt: null }]),
      ...lateEntryRows([
        { id: "a1", userId: null, fullName: "Asha Rao", email: "asha@example.com", phone: null, categoryId: "k", categoryDistance: "21K", categoryTitle: "Half", reason: "Missed it", status: "PENDING", adminNote: null, expiresAt: null, createdAt: "2026-12-01T00:00:00Z", reviewedAt: null, usedAt: null },
      ]),
      ...volunteerAppealRows([volunteer()]),
      ...sponsorOfferRows([offer() as never]),
    ];
    assert.deepEqual(
      rows.map((r) => [r.kind, r.source.key, r.source.manageHref.split("?")[0]]),
      [
        ["profiles", "school", "/admin/schools"],
        ["runner-limit", "company", "/admin/corporates"],
        ["late-entry", "runner", "/admin/registrations"],
        ["volunteer", "volunteer", "/admin/volunteers"],
        // A sponsor offer opens that sponsor's deal page (messages, terms, payments) rather than a generic list.
        ["sponsor-offer", "sponsor", "/admin/sponsor-deals/sp1"],
      ],
    );
    for (const r of rows) assert.ok(r.source.screen.length > 3, `${r.kind} names its screen`);
  });

  it("volunteer re-appeals show the reason, the earlier rejection and how often they asked", () => {
    const [row] = volunteerAppealRows([volunteer()]);
    assert.equal(row.status, "PENDING");
    assert.equal(row.reason, "I can attend both days now.");
    assert.equal(row.submittedAt, "2026-12-20T00:00:00Z", "waits from the re-appeal, not the first application");
    assert.deepEqual(Object.fromEntries(row.details).Appeal, "#2 (asked 2 times)");
    assert.equal(Object.fromEntries(row.details)["Rejected for"], "Roles were full.");
    assert.equal(row.allowsNote, "reject", "only a rejection carries a note");
    assert.equal(row.source.manageHref, "/admin/volunteers?q=ravi%40example.com");

    const [again] = volunteerAppealRows([volunteer({ status: "rejected", rejectionNote: "Still full." })]);
    assert.equal(again.status, "REJECTED");
    assert.equal(again.note, "Still full.");
    assert.equal(Object.fromEntries(again.details)["Rejected for"], undefined, "the decision note is not repeated as the old reason");
  });

  it("sponsor offers can be put in discussion, which keeps them open", () => {
    const [pending] = sponsorOfferRows([offer() as never]);
    assert.deepEqual(pending.decisions, ["approve", "discuss", "reject"]);
    assert.equal(pending.submittedAt, "2026-12-12T00:00:00Z", "an edited offer waits from the edit");
    const [talking] = sponsorOfferRows([offer({ status: "IN_DISCUSSION", adminNote: "Send the plan" }) as never]);
    assert.equal(talking.status, "IN_DISCUSSION");
    assert.equal(isOpenAppeal(talking.status), true);
    assert.deepEqual(talking.decisions, ["approve", "reject"]);
    assert.equal(talking.note, "Send the plan");
    assert.equal(isOpenAppeal("APPROVED"), false);
  });

  it("flags open items waiting 3 days or more; decided ones never", () => {
    const now = new Date("2026-12-21T12:00:00Z").getTime();
    assert.equal(waitingDays({ status: "PENDING", submittedAt: "2026-12-21T01:00:00Z" }, now), 0);
    assert.equal(isOverdue({ status: "PENDING", submittedAt: "2026-12-19T12:00:00Z" }, now), false);
    assert.equal(isOverdue({ status: "IN_DISCUSSION", submittedAt: "2026-12-18T12:00:00Z" }, now), true);
    assert.equal(isOverdue({ status: "APPROVED", submittedAt: "2026-11-01T00:00:00Z" }, now), false);
    assert.equal(waitingDays({ status: "PENDING", submittedAt: null }, now), null);
  });

  it("in-discussion offers sort with the open ones", () => {
    const [a] = sponsorOfferRows([offer({ id: "a", status: "IN_DISCUSSION", updatedAt: "2026-12-15T00:00:00Z" }) as never]);
    const [b] = sponsorOfferRows([offer({ id: "b", status: "APPROVED", updatedAt: "2026-12-20T00:00:00Z" }) as never]);
    assert.deepEqual(sortAppeals([b, a]).map((r) => r.status), ["IN_DISCUSSION", "APPROVED"]);
  });

  it("exports a CSV with the source columns and neutralised formulas", () => {
    const [row] = volunteerAppealRows([volunteer({ reappealReason: "=HYPERLINK(\"x\")", fullName: "Ravi, Kumar" })]);
    const csv = appealsCsv([row]);
    const [header, line] = csv.split("\r\n");
    assert.match(header, /^Type,From,Screen,Title/);
    assert.match(line, /^Volunteer re-appeals,Volunteer portal,My application > Re-appeal,"Ravi, Kumar"/);
    assert.match(line, /"'=HYPERLINK\(""x""\)"/);
  });

  it("the sidebar has a visible Appeals group with every queue", () => {
    const appeals = ADMIN_NAV.filter((i) => i.group === "Appeals");
    assert.deepEqual(
      appeals.map((i) => i.href),
      ["/admin/appeals", ...APPEAL_KINDS.map((k) => `/admin/appeals/${k}`)],
    );
    assert.ok(appeals.every((i) => !i.hidden));
  });
});
