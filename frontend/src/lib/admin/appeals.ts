import type { ApiAdminApplications, ApiAdminCommunity, ApiAdminQuotaAppeal, ApiAdminRunnerAppeal, ApiQuotaAppeal } from "@/lib/api";

/**
 * The admin Appeals section: every queue where a team, school, company or runner waits for a decision,
 * turned into one row shape so a single view can list, filter and decide them.
 */
export type AppealKind = "profiles" | "runner-limit" | "community-limit" | "member-limit" | "late-entry";

export const APPEAL_KINDS: AppealKind[] = ["profiles", "runner-limit", "community-limit", "member-limit", "late-entry"];

export const APPEAL_META: Record<AppealKind, { label: string; short: string; description: string; unit?: string; max?: number }> = {
  profiles: { label: "Profile approvals", short: "Profiles", description: "School and company profiles waiting for approval before they can register runners or start communities." },
  "runner-limit": { label: "Runner limit (50+)", short: "Runner limit", description: "Teams, schools and companies asking to register more than their runner limit (50 by default).", unit: "runners" },
  "community-limit": { label: "Community limit (5+)", short: "Community limit", description: "Teams, schools and companies asking to run more than their community limit (5 by default).", unit: "communities", max: 50 },
  "member-limit": { label: "Member limit (100+)", short: "Member limit", description: "Community owners asking for more than their member limit (100 by default).", unit: "members", max: 1000 },
  "late-entry": { label: "Late entry", short: "Late entry", description: "Runners asking to register for a race after its registration closed." },
};

export const isAppealKind = (v: string | undefined): v is AppealKind => !!v && (APPEAL_KINDS as string[]).includes(v);

export type AppealStatus = "PENDING" | "APPROVED" | "REJECTED" | "USED";

/** What the decision action needs to identify the item (see app/actions/adminAppeals.ts). */
export type AppealTarget =
  | { kind: "profile"; type: "school" | "corporate"; id: string }
  | { kind: "runner-limit"; type: "team" | "corporate" | "school"; id: string }
  | { kind: "community-limit"; userId: string }
  | { kind: "member-limit"; communityId: string }
  | { kind: "late-entry"; id: string };

export interface AppealRow {
  key: string;
  kind: AppealKind;
  /** Organisation, community or runner. */
  title: string;
  /** What kind of applicant (School, Company, Team, Community, Runner). */
  applicant: string;
  contact: { name: string; email: string; phone?: string | null } | null;
  /** Limit appeals: the current limit and the number asked for. */
  current?: number;
  requested?: number | null;
  /** Limit appeals: how much of the current limit is in use, when known. */
  used?: number;
  reason: string | null;
  details: Array<[string, string]>;
  status: AppealStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  note: string | null;
  target: AppealTarget;
  /** Approve with a number other than the one asked for (limit appeals). */
  amount?: { min: number; max: number };
  /** The decision can carry a note the applicant sees. */
  allowsNote: boolean;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : null);
const pairs = (list: Array<[string, unknown]>): Array<[string, string]> =>
  list.flatMap(([k, v]) => {
    const t = text(v);
    return t ? [[k, t] as [string, string]] : [];
  });
const profileStatus = (s: string): AppealStatus => (s === "approved" ? "APPROVED" : s === "rejected" ? "REJECTED" : "PENDING");
const GROUP_LABEL = { team: "Team", corporate: "Company", school: "School" } as const;

export function profileRows(apps: ApiAdminApplications): AppealRow[] {
  const school = apps.schools.map<AppealRow>((s) => ({
    key: `profile-school-${s.id}`,
    kind: "profiles",
    title: text(s.schoolName) ?? "School",
    applicant: "School",
    contact: { name: s.contact.fullName, email: s.contact.email, phone: s.contact.phone },
    reason: null,
    details: pairs([
      ["City", s.city],
      ["Board", s.boardAffiliation],
      ["Teacher in charge", s.teacherInCharge],
      ["Expected students", s.estimatedStudents],
    ]),
    status: profileStatus(s.status),
    submittedAt: text(s.submittedAt),
    decidedAt: null,
    note: null,
    target: { kind: "profile", type: "school", id: s.id },
    allowsNote: false,
  }));
  const company = apps.corporates.map<AppealRow>((c) => ({
    key: `profile-corporate-${c.id}`,
    kind: "profiles",
    title: text(c.companyName) ?? "Company",
    applicant: "Company",
    contact: { name: c.contact.fullName, email: c.contact.email, phone: c.contact.phone },
    reason: null,
    details: pairs([
      ["Email domain", c.officialEmailDomain],
      ["Designation", c.designation],
      ["GSTIN", c.gstin],
      ["Expected passes", c.estimatedPasses],
    ]),
    status: profileStatus(c.status),
    submittedAt: text(c.submittedAt),
    decidedAt: null,
    note: null,
    target: { kind: "profile", type: "corporate", id: c.id },
    allowsNote: false,
  }));
  return [...school, ...company];
}

export function runnerLimitRows(appeals: ApiQuotaAppeal[]): AppealRow[] {
  return appeals.map((a) => ({
    key: `runner-limit-${a.type}-${a.id}`,
    kind: "runner-limit",
    title: a.organizationName,
    applicant: GROUP_LABEL[a.type],
    contact: { name: a.contact.fullName, email: a.contact.email, phone: a.contact.phone },
    current: a.currentQuota,
    requested: a.requestedQuota,
    reason: a.reason,
    details: [],
    status: a.status,
    submittedAt: a.submittedAt,
    decidedAt: null,
    note: null,
    target: { kind: "runner-limit", type: a.type, id: a.id },
    amount: { min: Math.max(a.currentQuota + 1, 51), max: 100000 },
    allowsNote: false,
  }));
}

const ROLE_APPLICANT: Record<string, string> = { TEAM_CAPTAIN: "Team", SCHOOL_COORDINATOR: "School", CORPORATE_MANAGER: "Company" };

export function communityLimitRows(appeals: ApiAdminQuotaAppeal[]): AppealRow[] {
  return appeals
    .filter((a) => a.appeal.status !== "NONE")
    .map((a) => ({
      key: `community-limit-${a.userId}`,
      kind: "community-limit",
      title: a.organisation,
      applicant: ROLE_APPLICANT[a.owner.role ?? ""] ?? "Organiser",
      contact: { name: a.owner.name, email: a.owner.email },
      current: a.max,
      used: a.used,
      requested: a.appeal.requested,
      reason: a.appeal.reason,
      details: [],
      status: a.appeal.status as AppealStatus,
      submittedAt: a.appeal.submittedAt,
      decidedAt: a.appeal.decidedAt,
      note: a.appeal.note,
      target: { kind: "community-limit", userId: a.userId },
      amount: { min: a.max + 1, max: APPEAL_META["community-limit"].max! },
      allowsNote: true,
    }));
}

export function memberLimitRows(communities: ApiAdminCommunity[]): AppealRow[] {
  return communities
    .filter((c) => c.limitAppeal.status !== "NONE")
    .map((c) => ({
      key: `member-limit-${c.id}`,
      kind: "member-limit",
      title: c.name,
      applicant: "Community",
      contact: { name: c.owner.name, email: c.owner.email },
      current: c.maxMembers,
      used: c.memberCount,
      requested: c.limitAppeal.requested,
      reason: c.limitAppeal.reason,
      details: pairs([
        ["Organisation", c.clubName],
        ["City", c.city],
        ["Visibility", c.visibility === "PRIVATE" ? "Private" : "Public"],
      ]),
      status: c.limitAppeal.status as AppealStatus,
      submittedAt: c.limitAppeal.submittedAt,
      decidedAt: c.limitAppeal.decidedAt,
      note: null,
      target: { kind: "member-limit", communityId: c.id },
      amount: { min: c.maxMembers + 1, max: APPEAL_META["member-limit"].max! },
      allowsNote: true,
    }));
}

export function lateEntryRows(appeals: ApiAdminRunnerAppeal[]): AppealRow[] {
  return appeals.map((a) => ({
    key: `late-entry-${a.id}`,
    kind: "late-entry",
    title: a.fullName,
    applicant: "Runner",
    contact: { name: a.fullName, email: a.email, phone: a.phone },
    reason: a.reason,
    details: pairs([
      ["Race", `${a.categoryDistance} · ${a.categoryTitle}`],
      ["Window ends", a.expiresAt ? new Date(a.expiresAt).toLocaleString("en-IN") : null],
    ]),
    status: a.status,
    submittedAt: a.createdAt,
    decidedAt: a.reviewedAt,
    note: a.adminNote,
    target: { kind: "late-entry", id: a.id },
    allowsNote: true,
  }));
}

/** Oldest open items first (they have waited longest), then decided ones, newest first. */
export function sortAppeals(rows: AppealRow[]): AppealRow[] {
  const time = (r: AppealRow) => (r.submittedAt ? new Date(r.submittedAt).getTime() : 0);
  return [...rows].sort((a, b) => {
    const pa = a.status === "PENDING" ? 0 : 1;
    const pb = b.status === "PENDING" ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return pa === 0 ? time(a) - time(b) : time(b) - time(a);
  });
}
