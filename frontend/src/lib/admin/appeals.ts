import type {
  ApiAdminApplications,
  ApiAdminCommunity,
  ApiAdminQuotaAppeal,
  ApiAdminRunnerAppeal,
  ApiAdminSponsorOffer,
  ApiAdminVolunteerAppeal,
  ApiQuotaAppeal,
  ApiTourismAdminPackage,
} from "@/lib/api";

/**
 * The admin Appeals section: every queue where a runner, volunteer, team, school, company, community owner,
 * sponsor or tourism partner waits for a decision, turned into one row shape so a single view can list, filter and decide them.
 * Each row says which portal and screen it came from, and links to the record in its own admin page.
 */
export type AppealKind = "profiles" | "runner-limit" | "community-limit" | "member-limit" | "late-entry" | "volunteer" | "sponsor-offer" | "tourism-package";

export const APPEAL_KINDS: AppealKind[] = [
  "profiles",
  "runner-limit",
  "community-limit",
  "member-limit",
  "late-entry",
  "volunteer",
  "sponsor-offer",
  "tourism-package",
];

export const APPEAL_META: Record<AppealKind, { label: string; short: string; unit?: string; max?: number }> = {
  profiles: { label: "Profile approvals", short: "Profiles" },
  "runner-limit": { label: "Runner limit (50+)", short: "Runner limit", unit: "runners" },
  "community-limit": { label: "Community limit (5+)", short: "Community limit", unit: "communities", max: 50 },
  "member-limit": { label: "Member limit (100+)", short: "Member limit", unit: "members", max: 1000 },
  "late-entry": { label: "Late entry", short: "Late entry" },
  volunteer: { label: "Volunteer re-appeals", short: "Volunteers" },
  "sponsor-offer": { label: "Sponsor offers", short: "Sponsors" },
  "tourism-package": { label: "Tourism packages", short: "Tourism" },
};

/** The portal an appeal came from (the "From" filter). */
export type AppealSourceKey = "runner" | "volunteer" | "team" | "school" | "company" | "community" | "sponsor" | "tourism";

export const APPEAL_SOURCES: { key: AppealSourceKey; label: string }[] = [
  { key: "runner", label: "Runner portal" },
  { key: "volunteer", label: "Volunteer portal" },
  { key: "team", label: "Team portal" },
  { key: "school", label: "School portal" },
  { key: "company", label: "Company portal" },
  { key: "community", label: "Community owners" },
  { key: "sponsor", label: "Sponsor portal" },
  { key: "tourism", label: "Tourism portal" },
];

export const sourceLabel = (k: AppealSourceKey): string => APPEAL_SOURCES.find((s) => s.key === k)?.label ?? k;

/** Where the appeal was sent from, and where its record is managed in the admin console. */
export interface AppealSource {
  key: AppealSourceKey;
  /** The screen in that portal, e.g. "Squad roster > Appeal for 50+ limit". */
  screen: string;
  manageHref: string;
  manageLabel: string;
}

/** Days an open item may wait before it is flagged as overdue. */
export const APPEAL_OVERDUE_DAYS = 3;

export const isAppealKind = (v: string | undefined): v is AppealKind => !!v && (APPEAL_KINDS as string[]).includes(v);

export type AppealStatus = "PENDING" | "IN_DISCUSSION" | "APPROVED" | "REJECTED" | "USED";

/** Still waiting on the organisers (in discussion counts as open). */
export const isOpenAppeal = (s: AppealStatus): boolean => s === "PENDING" || s === "IN_DISCUSSION";

export type AppealDecisionKind = "approve" | "reject" | "discuss";

/** What the decision action needs to identify the item (see app/actions/adminAppeals.ts). */
export type AppealTarget =
  | { kind: "profile"; type: "school" | "corporate"; id: string }
  | { kind: "runner-limit"; type: "team" | "corporate" | "school"; id: string }
  | { kind: "community-limit"; userId: string }
  | { kind: "member-limit"; communityId: string }
  | { kind: "late-entry"; id: string }
  | { kind: "volunteer"; id: string }
  | { kind: "sponsor-offer"; id: string; version?: string }
  // version: the package as staff saw it, so an approval never publishes a newer, unreviewed edit.
  | { kind: "tourism-package"; id: string; version?: string };

export interface AppealRow {
  key: string;
  kind: AppealKind;
  /** Organisation, community or runner. */
  title: string;
  /** What kind of applicant (School, Company, Team, Community, Runner, Volunteer, Sponsor). */
  applicant: string;
  source: AppealSource;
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
  /** The decision can carry a note the applicant sees ("reject" = only when rejecting). */
  allowsNote: boolean | "reject";
  /** Decisions offered while the item is open (default approve and reject). */
  decisions?: AppealDecisionKind[];
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : null);
const pairs = (list: Array<[string, unknown]>): Array<[string, string]> =>
  list.flatMap(([k, v]) => {
    const t = text(v);
    return t ? [[k, t] as [string, string]] : [];
  });
const profileStatus = (s: string): AppealStatus => (s === "approved" ? "APPROVED" : s === "rejected" ? "REJECTED" : "PENDING");
const GROUP_LABEL = { team: "Team", corporate: "Company", school: "School" } as const;
const GROUP_SOURCE = { team: "team", corporate: "company", school: "school" } as const;
const GROUP_ADMIN = {
  team: { manageHref: "/admin/teams", manageLabel: "Open in Teams" },
  corporate: { manageHref: "/admin/corporates", manageLabel: "Open in Corporates" },
  school: { manageHref: "/admin/schools", manageLabel: "Open in Schools" },
} as const;

export function profileRows(apps: ApiAdminApplications): AppealRow[] {
  const school = apps.schools.map<AppealRow>((s) => ({
    key: `profile-school-${s.id}`,
    kind: "profiles",
    title: text(s.schoolName) ?? "School",
    applicant: "School",
    source: { key: "school", screen: "School sign-up form", manageHref: "/admin/schools", manageLabel: "Open in Schools" },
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
    source: { key: "company", screen: "Company sign-up form", manageHref: "/admin/corporates", manageLabel: "Open in Corporates" },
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
    source: { key: GROUP_SOURCE[a.type], screen: "Squad roster > Appeal for 50+ limit", ...GROUP_ADMIN[a.type] },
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
const ROLE_SOURCE: Record<string, AppealSourceKey> = { TEAM_CAPTAIN: "team", SCHOOL_COORDINATOR: "school", CORPORATE_MANAGER: "company" };

export function communityLimitRows(appeals: ApiAdminQuotaAppeal[]): AppealRow[] {
  return appeals
    .filter((a) => a.appeal.status !== "NONE")
    .map((a) => ({
      key: `community-limit-${a.userId}`,
      kind: "community-limit",
      title: a.organisation,
      applicant: ROLE_APPLICANT[a.owner.role ?? ""] ?? "Organiser",
      source: {
        key: ROLE_SOURCE[a.owner.role ?? ""] ?? "community",
        screen: "Communities > Ask for more communities",
        manageHref: "/admin/communities",
        manageLabel: "Open in Communities",
      },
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
      source: {
        key: "community",
        screen: "Manage community > Member limit",
        manageHref: `/admin/communities?q=${encodeURIComponent(c.name)}`,
        manageLabel: "Open in Communities",
      },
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
    source: {
      key: "runner",
      screen: "Race registration > Late-entry appeal",
      manageHref: "/admin/registrations",
      manageLabel: "Open in Runners",
    },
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

const VOLUNTEER_STATUS: Record<string, AppealStatus> = { pending: "PENDING", approved: "APPROVED", rejected: "REJECTED" };

export function volunteerAppealRows(appeals: ApiAdminVolunteerAppeal[]): AppealRow[] {
  return appeals.map((a) => {
    const status = VOLUNTEER_STATUS[a.status] ?? "PENDING";
    return {
      key: `volunteer-${a.id}`,
      kind: "volunteer",
      title: a.fullName,
      applicant: "Volunteer",
      source: {
        key: "volunteer",
        screen: "My application > Re-appeal",
        manageHref: `/admin/volunteers?q=${encodeURIComponent(a.email)}`,
        manageLabel: "Open in Volunteers",
      },
      contact: { name: a.fullName, email: a.email, phone: a.phone },
      reason: a.reappealReason,
      details: pairs([
        ["Preferred role", a.rolePreference],
        ["Appeal", a.reappealCount > 1 ? `#${a.reappealCount} (asked ${a.reappealCount} times)` : "First re-appeal"],
        // While it waits, this is the rejection being appealed; after a new rejection it is that decision's note (shown below).
        ["Rejected for", status === "PENDING" ? a.rejectionNote : null],
        ["Rejected on", status === "PENDING" && a.rejectedAt ? new Date(a.rejectedAt).toLocaleDateString("en-IN") : null],
      ]),
      status,
      submittedAt: a.reappealedAt,
      decidedAt: null,
      note: status === "REJECTED" ? a.rejectionNote : null,
      target: { kind: "volunteer", id: a.id },
      allowsNote: "reject",
    };
  });
}

const OFFER_STATUS: Record<string, AppealStatus> = { PENDING: "PENDING", IN_DISCUSSION: "IN_DISCUSSION", APPROVED: "APPROVED", REJECTED: "REJECTED" };

export function sponsorOfferRows(offers: ApiAdminSponsorOffer[]): AppealRow[] {
  return offers.map((o) => {
    const status = OFFER_STATUS[o.status] ?? "PENDING";
    return {
      key: `sponsor-offer-${o.id}`,
      kind: "sponsor-offer",
      title: o.title,
      applicant: "Sponsor",
      source: {
        key: "sponsor",
        screen: "Offers & Appeals",
        manageHref: `/admin/sponsor-deals/${o.sponsorId}`,
        manageLabel: "Open the sponsor's deal",
      },
      contact: { name: o.contact.fullName, email: o.contact.email, phone: o.contact.phone },
      reason: o.description,
      details: pairs([
        ["Brand", o.brandName],
        ["Category", o.offerCategory],
        ["Estimated value", o.estimatedValue],
        ["Tier of interest", o.tierInterest],
      ]),
      status,
      // An offer edited after a rejection goes back to review; it waits from that edit.
      submittedAt: o.updatedAt ?? o.createdAt,
      decidedAt: o.reviewedAt,
      note: o.adminNote,
      target: { kind: "sponsor-offer", id: o.id, version: o.updatedAt },
      allowsNote: true,
      decisions: status === "IN_DISCUSSION" ? ["approve", "reject"] : ["approve", "discuss", "reject"],
    };
  });
}

const TOURISM_PKG_STATUS: Record<string, AppealStatus> = {
  DRAFT: "PENDING",
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  HIDDEN: "REJECTED",
};

export function tourismPackageRows(packages: ApiTourismAdminPackage[]): AppealRow[] {
  return packages.map((p) => {
    const status = TOURISM_PKG_STATUS[p.status] ?? "PENDING";
    return {
      key: `tourism-package-${p.id}`,
      kind: "tourism-package",
      title: p.title,
      applicant: "Tourism partner",
      source: {
        key: "tourism",
        screen: "Listing and runner offers",
        manageHref: "/admin/tourism",
        manageLabel: "Open in Tourism",
      },
      contact: {
        name: p.partner.contactName || p.partner.businessName,
        email: p.partner.contactEmail || "",
        phone: p.partner.contactPhone,
      },
      reason: p.summary,
      details: pairs([
        ["Partner", p.partner.businessName],
        ["Location", p.partner.location],
        ["Kind", p.kind],
        ["Price", `₹${p.priceInr} / ${p.unitLabel}`],
        ["Status", p.status],
      ]),
      status,
      submittedAt: p.submittedAt ?? p.updatedAt,
      decidedAt: p.reviewedAt ?? null,
      note: p.adminNote,
      target: { kind: "tourism-package", id: p.id, version: p.updatedAt },
      allowsNote: "reject",
    };
  });
}

/** Days an open item has waited (0 = today), or null when it is decided or has no date. */
export function waitingDays(row: Pick<AppealRow, "status" | "submittedAt">, now = Date.now()): number | null {
  if (!isOpenAppeal(row.status) || !row.submittedAt) return null;
  return Math.max(0, Math.floor((now - new Date(row.submittedAt).getTime()) / 86_400_000));
}

export const isOverdue = (row: Pick<AppealRow, "status" | "submittedAt">, now = Date.now()): boolean => (waitingDays(row, now) ?? 0) >= APPEAL_OVERDUE_DAYS;

/** Oldest open items first (they have waited longest), then decided ones, newest first. */
export function sortAppeals(rows: AppealRow[]): AppealRow[] {
  const time = (r: AppealRow) => (r.submittedAt ? new Date(r.submittedAt).getTime() : 0);
  return [...rows].sort((a, b) => {
    const pa = isOpenAppeal(a.status) ? 0 : 1;
    const pb = isOpenAppeal(b.status) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return pa === 0 ? time(a) - time(b) : time(b) - time(a);
  });
}

/** CSV of the appeals as shown (spreadsheet formulas are neutralised). */
export function appealsCsv(rows: AppealRow[]): string {
  const cell = (v: string | number | null | undefined) => {
    let t = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const header = ["Type", "From", "Screen", "Title", "Applicant", "Contact", "Email", "Phone", "Status", "Current", "Requested", "Reason", "Submitted", "Decision note"];
  const lines = rows.map((r) =>
    [
      APPEAL_META[r.kind].label,
      sourceLabel(r.source.key),
      r.source.screen,
      r.title,
      r.applicant,
      r.contact?.name,
      r.contact?.email,
      r.contact?.phone,
      r.status,
      r.current,
      r.requested,
      r.reason,
      r.submittedAt,
      r.note,
    ]
      .map(cell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n");
}
