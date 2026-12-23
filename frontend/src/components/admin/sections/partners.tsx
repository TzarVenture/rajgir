"use client";

import { useMemo, useState } from "react";
import { LuCheck, LuMessageSquare, LuTrash2, LuX } from "react-icons/lu";
import {
  adminApproveVolunteerAction,
  adminDeleteSponsorGiveawayAction,
  adminDeleteSponsorOfferAction,
  adminRejectVolunteerAction,
  adminReviewApplicationAction,
  adminReviewInfluencerAction,
  adminReviewQuotaAppealAction,
  adminReviewRunnerAppealAction,
  adminReviewSponsorGiveawayAction,
  adminReviewSponsorOfferAction,
} from "@/app/actions/adminOps";
import type { ApiAdminApplications, ApiAdminRunnerAppeal, ApiAdminSponsorSubmissions, ApiQuotaAppeal, ApiVolunteer } from "@/lib/api";
import type { AdminInfluencer } from "@/lib/admin/sectionData";
import { Badge, Button, ChoiceChip } from "@/components/ui";
import Link from "next/link";
import { AdminTable, EmptyRow, Panel, PersonCell, StatusBadge, Toolbar, formatDateTime, matches, td, useAdminAction } from "@/components/admin/shared";

export type PartnerType = "corporate" | "school" | "sponsor" | "vendor" | "tourism";
type AppRow = ApiAdminApplications["corporates"][number];

/** How each application type is named and summarised. */
const PARTNER_META: Record<PartnerType, { label: string; list: keyof ApiAdminApplications; name: (r: AppRow) => string; detail: (r: AppRow) => string }> = {
  corporate: {
    label: "Corporate",
    list: "corporates",
    name: (r) => String(r.companyName ?? "Company"),
    detail: (r) => [r.estimatedPasses ? `${r.estimatedPasses} passes` : "", r.gstin ? `GSTIN ${r.gstin}` : ""].filter(Boolean).join(" | "),
  },
  school: {
    label: "School",
    list: "schools",
    name: (r) => String(r.schoolName ?? "School"),
    detail: (r) => [r.estimatedStudents ? `${r.estimatedStudents} students` : "", r.boardAffiliation, r.city].filter(Boolean).map(String).join(" | "),
  },
  sponsor: {
    label: "Sponsor",
    list: "sponsors",
    name: (r) => String(r.brandName ?? "Sponsor"),
    detail: (r) => [r.tierInterest, r.budgetBand, r.industry].filter(Boolean).map(String).join(" | "),
  },
  vendor: {
    label: "Vendor",
    list: "vendors",
    name: (r) => String(r.businessName ?? "Vendor"),
    detail: (r) => [r.stallNumber ? `Stall ${r.stallNumber}` : "", r.stallCategory, r.stallSize, r.fssaiNumber ? `FSSAI ${r.fssaiNumber}` : ""].filter(Boolean).map(String).join(" | "),
  },
  tourism: {
    label: "Tourism",
    list: "tourism",
    name: (r) => String(r.businessName ?? "Tourism partner"),
    detail: (r) =>
      [
        r.serviceType,
        r.location,
        r.inventoryCapacity ? `Capacity ${r.inventoryCapacity}` : "",
        // Verification documents are opened from Tourism → Verification.
        r.verified ? "Verified business" : Number(r.documentCount ?? 0) > 0 ? `${r.documentCount} verification document${Number(r.documentCount) === 1 ? "" : "s"}` : "",
      ]
        .filter(Boolean)
        .map(String)
        .join(" | "),
  },
};

const isHotel = (r: AppRow) => /hotel|resort|homestay|stay/i.test(String(r.serviceType ?? ""));

type StatusFilter = "pending" | "all";

/** Application list with approve / reject, for one or more partner types. */
export function ApplicationsPanel({
  applications,
  types,
  filterRow,
  title = "Applications",
  defaultStatus = "pending",
}: {
  applications: ApiAdminApplications;
  types: PartnerType[];
  filterRow?: (type: PartnerType, row: AppRow) => boolean;
  title?: string;
  defaultStatus?: StatusFilter;
}) {
  const { run, confirmRun, pending } = useAdminAction();
  const [status, setStatus] = useState<StatusFilter>(defaultStatus);
  const [search, setSearch] = useState("");

  const all = useMemo(
    () =>
      types.flatMap((type) =>
        (applications[PARTNER_META[type].list] ?? [])
          .filter((row) => (filterRow ? filterRow(type, row) : true))
          .map((row) => ({ type, row, name: PARTNER_META[type].name(row), detail: PARTNER_META[type].detail(row) })),
      ),
    [applications, types, filterRow],
  );
  const pendingCount = all.filter((a) => a.row.status === "pending").length;
  const shown = all.filter((a) => (status === "all" || a.row.status === "pending") && matches(search, a.name, a.detail, a.row.contact.fullName, a.row.contact.email));

  const review = (type: PartnerType, id: string, name: string, decision: "approve" | "reject") => {
    const action = () => adminReviewApplicationAction(type, id, decision);
    if (decision === "approve") run(action, `${name} approved.`);
    else confirmRun(`Reject ${name}? Their account will be suspended and they will no longer be able to sign in.`, action, `${name} rejected.`);
  };

  return (
    <div className="space-y-3">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search organisation or contact...">
        <ChoiceChip selected={status === "pending"} onClick={() => setStatus("pending")}>
          Waiting ({pendingCount})
        </ChoiceChip>
        <ChoiceChip selected={status === "all"} onClick={() => setStatus("all")}>
          All ({all.length})
        </ChoiceChip>
      </Toolbar>
      <AdminTable
        columns={types.length > 1 ? ["Type", "Organisation", "Contact", "Submitted", "Status", "Actions"] : ["Organisation", "Contact", "Submitted", "Status", "Actions"]}
        isEmpty={shown.length === 0}
        empty={status === "pending" ? "Nothing waiting for approval." : "No applications yet."}
        caption={title}
      >
        {shown.map(({ type, row, name, detail }) => (
          <tr key={`${type}-${row.id}`}>
            {types.length > 1 ? (
              <td className={td}>
                <Badge tone="neutral">{PARTNER_META[type].label}</Badge>
              </td>
            ) : null}
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{name}</p>
              {detail ? <p className="text-xs text-charcoal-500">{detail}</p> : null}
              {type === "sponsor" ? (
                <Link href={`/admin/sponsor-deals/${row.id}`} className="text-xs font-semibold text-brand-red hover:underline">
                  Open deal, messages &amp; payments
                </Link>
              ) : null}
            </td>
            <td className={`${td} text-xs text-charcoal-600`}>
              <PersonCell name={row.contact.fullName} src={row.contact.avatarUrl}>
                {row.contact.fullName}
                <br />
                {row.contact.email} | {row.contact.phone || "-"}
              </PersonCell>
            </td>
            <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(String(row.submittedAt ?? ""))}</td>
            <td className={td}>
              <StatusBadge status={row.status} />
            </td>
            <td className={td}>
              {row.status === "pending" ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending} onClick={() => review(type, row.id, name, "approve")}>
                    Approve
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={pending} onClick={() => review(type, row.id, name, "reject")}>
                    Reject
                  </Button>
                </div>
              ) : null}
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}

/** 50+ runner quota appeals from teams, companies and schools. */
export function QuotaAppealsPanel({ appeals, types }: { appeals: ApiQuotaAppeal[]; types: Array<ApiQuotaAppeal["type"]> }) {
  const { run, confirmRun, pending } = useAdminAction();
  const shown = appeals.filter((a) => types.includes(a.type));
  const waiting = shown.filter((a) => a.status === "PENDING").length;

  return (
    <Panel title={`50+ runner quota appeals (${waiting} waiting)`}>
      {shown.length === 0 ? (
        <EmptyRow>No quota appeals submitted.</EmptyRow>
      ) : (
        <ul className="divide-y divide-charcoal-100">
          {shown.map((a) => (
            <li key={`${a.type}-${a.id}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="brand">{a.type}</Badge>
                  <span className="break-words font-bold text-charcoal-900">{a.organizationName}</span>
                  <StatusBadge status={a.status} />
                </div>
                <p className="mt-1 break-words text-xs text-charcoal-600">
                  {a.contact.fullName} ({a.contact.email}) | Current limit <strong>{a.currentQuota}</strong>, requested <strong>{a.requestedQuota ?? "-"}</strong>
                  {a.submittedAt ? ` | ${formatDateTime(a.submittedAt)}` : ""}
                </p>
                {a.reason ? <p className="mt-1 break-words text-xs italic text-charcoal-500">&ldquo;{a.reason}&rdquo;</p> : null}
              </div>
              {a.status === "PENDING" ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={LuCheck}
                    disabled={pending || !a.requestedQuota}
                    onClick={() => run(() => adminReviewQuotaAppealAction(a.type, a.id, "approve", a.requestedQuota ?? undefined), `${a.organizationName}: limit raised to ${a.requestedQuota}.`)}
                  >
                    Approve {a.requestedQuota ?? ""}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={LuX}
                    disabled={pending}
                    onClick={() => confirmRun(`Reject the quota appeal from ${a.organizationName}?`, () => adminReviewQuotaAppealAction(a.type, a.id, "reject"), `${a.organizationName}: appeal rejected.`)}
                  >
                    Reject
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

type ApprovalTab = "all" | "partners" | "appeals" | "sponsor-items" | "volunteers" | "influencers";
type ApprovalStatusFilter = "waiting" | "all";

interface UnifiedApprovalItem {
  key: string;
  category: Exclude<ApprovalTab, "all">;
  typeLabel: string;
  title: string;
  subtitle: string;
  contactName: string;
  contactMeta: string;
  submittedAt?: string | null;
  status: string;
  isWaiting: boolean;
  onApprove: () => void;
  onReject: () => void;
  onDelete?: () => void;
  approveDisabled?: boolean;
}

/** Unified industrial Approvals Queue: one search bar, one status filter, one consistent table across all categories. */
export function ApprovalsSection({
  appeals,
  runnerAppeals = [],
  sponsorSubmissions = { offers: [], giveaways: [] },
  applications,
  volunteers = [],
  influencers = [],
}: {
  appeals: ApiQuotaAppeal[];
  runnerAppeals?: ApiAdminRunnerAppeal[];
  sponsorSubmissions?: ApiAdminSponsorSubmissions;
  applications: ApiAdminApplications;
  volunteers?: ApiVolunteer[];
  influencers?: AdminInfluencer[];
}) {
  const { run, confirmRun, pending } = useAdminAction();
  const [tab, setTab] = useState<ApprovalTab>("all");
  const [statusFilter, setStatusFilter] = useState<ApprovalStatusFilter>("waiting");
  const [search, setSearch] = useState("");

  const items = useMemo<UnifiedApprovalItem[]>(() => {
    const partnerItems: UnifiedApprovalItem[] = (["corporate", "school", "sponsor", "vendor", "tourism"] as PartnerType[]).flatMap((type) =>
      (applications[PARTNER_META[type].list] ?? []).map((row) => {
        const name = PARTNER_META[type].name(row);
        const st = row.status ?? "pending";
        return {
          key: `partner-${type}-${row.id}`,
          category: "partners",
          typeLabel: PARTNER_META[type].label,
          title: name,
          subtitle: PARTNER_META[type].detail(row),
          contactName: row.contact.fullName,
          contactMeta: [row.contact.email, row.contact.phone].filter(Boolean).join(" | "),
          submittedAt: typeof row.submittedAt === "string" ? row.submittedAt : undefined,
          status: st,
          isWaiting: st === "pending",
          onApprove: () => run(() => adminReviewApplicationAction(type, row.id, "approve"), `${name} approved.`),
          onReject: () =>
            confirmRun(
              `Reject ${name}? Their account will be suspended.`,
              () => adminReviewApplicationAction(type, row.id, "reject"),
              `${name} rejected.`,
            ),
        };
      }),
    );

    const appealItems: UnifiedApprovalItem[] = appeals.map((a) => ({
      key: `appeal-${a.type}-${a.id}`,
      category: "appeals",
      typeLabel: `${a.type[0]?.toUpperCase() ?? ""}${a.type.slice(1)} Appeal`,
      title: a.organizationName,
      subtitle: `Quota ${a.currentQuota} → ${a.requestedQuota ?? "-"}${a.reason ? ` | "${a.reason}"` : ""}`,
      contactName: a.contact.fullName,
      contactMeta: a.contact.email,
      submittedAt: a.submittedAt,
      status: a.status,
      isWaiting: a.status === "PENDING",
      approveDisabled: !a.requestedQuota,
      onApprove: () =>
        run(
          () => adminReviewQuotaAppealAction(a.type, a.id, "approve", a.requestedQuota ?? undefined),
          `${a.organizationName}: limit raised to ${a.requestedQuota}.`,
        ),
      onReject: () =>
        confirmRun(
          `Reject the quota appeal from ${a.organizationName}?`,
          () => adminReviewQuotaAppealAction(a.type, a.id, "reject"),
          `${a.organizationName}: appeal rejected.`,
        ),
    }));

    const volunteerItems: UnifiedApprovalItem[] = volunteers.map((v) => {
      const st = v.status ?? "pending";
      return {
        key: `volunteer-${v.id}`,
        category: "volunteers",
        typeLabel: "Volunteer",
        title: v.fullName,
        subtitle: `Preferred: ${v.rolePreference}`,
        contactName: v.fullName,
        contactMeta: [v.email, v.phone].filter(Boolean).join(" | "),
        submittedAt: v.submittedAt,
        status: st,
        isWaiting: st === "pending",
        onApprove: () => run(() => adminApproveVolunteerAction(v.id), `${v.fullName} approved.`),
        onReject: () =>
          confirmRun(
            `Reject ${v.fullName}? They will not have access to volunteer check-in, attendance, or station tools unless they re-appeal and are approved.`,
            () => adminRejectVolunteerAction(v.id),
            `${v.fullName} rejected.`,
          ),
      };
    });

    const influencerItems: UnifiedApprovalItem[] = influencers.map((inf) => {
      const st = inf.status ?? "pending";
      return {
        key: `influencer-${inf.id}`,
        category: "influencers",
        typeLabel: "Influencer",
        title: inf.stageName ? `${inf.fullName} (${String(inf.stageName)})` : inf.fullName,
        subtitle: `${inf.primaryPlatform} | ${inf.followerCount} followers`,
        contactName: inf.fullName,
        contactMeta: inf.email,
        submittedAt: typeof inf.createdAt === "string" ? inf.createdAt : undefined,
        status: st,
        isWaiting: st === "pending",
        onApprove: () => run(() => adminReviewInfluencerAction(inf.id, "approve"), `${inf.fullName} approved.`),
        onReject: () =>
          confirmRun(
            `Reject ${inf.fullName}? Their account will be suspended.`,
            () => adminReviewInfluencerAction(inf.id, "reject"),
            `${inf.fullName} rejected.`,
          ),
      };
    });

    const runnerAppealItems: UnifiedApprovalItem[] = runnerAppeals.map((a) => ({
      key: `runner-appeal-${a.id}`,
      category: "appeals",
      typeLabel: "Runner Late Entry",
      title: `${a.categoryDistance} — ${a.categoryTitle}`,
      subtitle: a.reason,
      contactName: a.fullName,
      contactMeta: [a.email, a.phone].filter(Boolean).join(" | "),
      submittedAt: a.createdAt,
      status: a.status,
      isWaiting: a.status === "PENDING",
      onApprove: () =>
        run(
          () => adminReviewRunnerAppealAction(a.id, "approve", 48),
          `Approved late entry for ${a.fullName} (${a.categoryDistance}) for 48 hours.`,
        ),
      onReject: () =>
        confirmRun(
          `Reject late-entry appeal from ${a.fullName} for ${a.categoryDistance}?`,
          () => adminReviewRunnerAppealAction(a.id, "reject"),
          `Rejected late-entry appeal from ${a.fullName}.`,
        ),
    }));

    const sponsorOfferItems: UnifiedApprovalItem[] = (sponsorSubmissions.offers ?? []).map((o) => ({
      key: `sponsor-offer-${o.id}`,
      category: "sponsor-items",
      typeLabel: "Sponsor Offer",
      title: `${o.brandName} — ${o.title}`,
      subtitle: `[${o.offerCategory}] ${o.description}${o.estimatedValue ? ` • Value: ${o.estimatedValue}` : ""}`,
      contactName: o.contact.fullName,
      contactMeta: [o.contact.email, o.contact.phone].filter(Boolean).join(" | "),
      submittedAt: o.createdAt,
      status: o.status,
      isWaiting: o.status === "PENDING" || o.status === "IN_DISCUSSION",
      onApprove: () => run(() => adminReviewSponsorOfferAction(o.id, "approve", undefined, o.updatedAt), `Approved offer "${o.title}".`),
      onReject: () =>
        confirmRun(
          `Reject sponsor offer "${o.title}" from ${o.brandName}?`,
          () => adminReviewSponsorOfferAction(o.id, "reject", undefined, o.updatedAt),
          `Rejected offer "${o.title}".`,
        ),
      onDelete: () =>
        confirmRun(
          `Delete sponsor offer "${o.title}" permanently?`,
          () => adminDeleteSponsorOfferAction(o.id),
          `Deleted offer "${o.title}".`,
        ),
    }));

    const sponsorGiveawayItems: UnifiedApprovalItem[] = (sponsorSubmissions.giveaways ?? []).map((g) => ({
      key: `sponsor-giveaway-${g.id}`,
      category: "sponsor-items",
      typeLabel: "Sponsor Giveaway",
      title: `${g.brandName} — ${g.title}`,
      subtitle: `[${g.distributionChannel}] Qty: ${g.quantity}${g.couponCode ? ` • Code: ${g.couponCode}` : ""} — ${g.description}`,
      contactName: g.contact.fullName,
      contactMeta: [g.contact.email, g.contact.phone].filter(Boolean).join(" | "),
      submittedAt: g.createdAt,
      status: g.status,
      isWaiting: g.status === "PENDING" || g.status === "IN_DISCUSSION",
      onApprove: () => run(() => adminReviewSponsorGiveawayAction(g.id, "approve", undefined, true, g.updatedAt), `Approved giveaway "${g.title}".`),
      onReject: () =>
        confirmRun(
          `Reject giveaway "${g.title}" from ${g.brandName}?`,
          () => adminReviewSponsorGiveawayAction(g.id, "reject", undefined, undefined, g.updatedAt),
          `Rejected giveaway "${g.title}".`,
        ),
      onDelete: () =>
        confirmRun(
          `Delete sponsor giveaway "${g.title}" permanently?`,
          () => adminDeleteSponsorGiveawayAction(g.id),
          `Deleted giveaway "${g.title}".`,
        ),
    }));

    return [...partnerItems, ...appealItems, ...runnerAppealItems, ...sponsorOfferItems, ...sponsorGiveawayItems, ...volunteerItems, ...influencerItems].sort((a, b) => {
      const ta = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const tb = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return tb - ta;
    });
  }, [applications, appeals, runnerAppeals, sponsorSubmissions, volunteers, influencers, run, confirmRun]);

  const waitingByCategory = useMemo(
    () => ({
      all: items.filter((i) => i.isWaiting).length,
      partners: items.filter((i) => i.category === "partners" && i.isWaiting).length,
      appeals: items.filter((i) => i.category === "appeals" && i.isWaiting).length,
      "sponsor-items": items.filter((i) => i.category === "sponsor-items" && i.isWaiting).length,
      volunteers: items.filter((i) => i.category === "volunteers" && i.isWaiting).length,
      influencers: items.filter((i) => i.category === "influencers" && i.isWaiting).length,
    }),
    [items],
  );

  const tabItems = useMemo(() => (tab === "all" ? items : items.filter((i) => i.category === tab)), [items, tab]);
  const tabWaitingCount = tabItems.filter((i) => i.isWaiting).length;

  const shown = useMemo(
    () =>
      tabItems.filter(
        (i) =>
          (statusFilter === "all" || i.isWaiting) &&
          matches(search, i.typeLabel, i.title, i.subtitle, i.contactName, i.contactMeta),
      ),
    [tabItems, statusFilter, search],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter approvals by category">
        {(
          [
            ["all", `All (${waitingByCategory.all})`],
            ["partners", `Partners & Groups (${waitingByCategory.partners})`],
            ["appeals", `Appeals (${waitingByCategory.appeals})`],
            ["sponsor-items", `Sponsor Offers & Giveaways (${waitingByCategory["sponsor-items"]})`],
            ["volunteers", `Volunteers (${waitingByCategory.volunteers})`],
            ["influencers", `Influencers (${waitingByCategory.influencers})`],
          ] as const
        ).map(([value, label]) => (
          <ChoiceChip key={value} selected={tab === value} onClick={() => setTab(value)}>
            {label}
          </ChoiceChip>
        ))}
      </div>

      <Toolbar search={search} onSearch={setSearch} placeholder="Search applicant, organisation, email, phone...">
        <ChoiceChip selected={statusFilter === "waiting"} onClick={() => setStatusFilter("waiting")}>
          Waiting ({tabWaitingCount})
        </ChoiceChip>
        <ChoiceChip selected={statusFilter === "all"} onClick={() => setStatusFilter("all")}>
          All ({tabItems.length})
        </ChoiceChip>
      </Toolbar>

      <AdminTable
        columns={["Type", "Applicant / Organisation", "Contact", "Submitted", "Status", "Actions"]}
        isEmpty={shown.length === 0}
        empty={statusFilter === "waiting" ? "Nothing waiting for approval in this category." : "No records match."}
        caption="Approvals queue"
      >
        {shown.map((item) => (
          <tr key={item.key}>
            <td className={td}>
              <Badge tone="neutral">{item.typeLabel}</Badge>
            </td>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{item.title}</p>
              {item.subtitle ? <p className="text-xs text-charcoal-500">{item.subtitle}</p> : null}
            </td>
            <td className={`${td} text-xs`}>
              <p className="font-medium text-charcoal-800">{item.contactName}</p>
              <p className="text-charcoal-500">{item.contactMeta || "-"}</p>
            </td>
            <td className={`${td} text-xs text-charcoal-600`}>{item.submittedAt ? formatDateTime(item.submittedAt) : "-"}</td>
            <td className={td}>
              <StatusBadge status={item.status} />
            </td>
            <td className={td}>
              <div className="flex flex-wrap gap-2">
                {item.isWaiting ? (
                  <>
                    <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending || item.approveDisabled} onClick={item.onApprove}>
                      Approve
                    </Button>
                    <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={pending} onClick={item.onReject}>
                      Reject
                    </Button>
                  </>
                ) : null}
                {item.onDelete ? (
                  <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={item.onDelete}>
                    Delete
                  </Button>
                ) : null}
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}

const PARTNER_TABS = [
  ["all", "All"],
  ["corporates", "Corporates"],
  ["schools", "Schools"],
  ["sponsors", "Sponsors"],
  ["vendors", "Vendors"],
  ["hotels", "Hotels"],
  ["tourism", "Tourism"],
] as const;

type PartnerTab = (typeof PARTNER_TABS)[number][0];

function SponsorSubmissionsAdminPanel({ sponsorSubmissions }: { sponsorSubmissions: ApiAdminSponsorSubmissions }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [notes, setNotes] = useState<Record<string, string>>({});

  return (
    <div className="space-y-6">
      <Panel title={`Sponsor Offers & Appeals (${sponsorSubmissions.offers.length})`}>
        <AdminTable
          columns={["Sponsor", "Offer Details", "Status & Note", "Actions"]}
          isEmpty={sponsorSubmissions.offers.length === 0}
          empty="No sponsor offers submitted yet."
          caption="Sponsor offers"
        >
          {sponsorSubmissions.offers.map((o) => (
            <tr key={o.id}>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{o.brandName}</p>
                <p className="text-xs text-charcoal-500">{o.tierInterest} • {o.contact.email}</p>
              </td>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{o.title}</p>
                <p className="text-xs text-charcoal-600">[{o.offerCategory}]{o.estimatedValue ? ` • Est: ${o.estimatedValue}` : ""}</p>
                <p className="mt-1 text-xs text-charcoal-700">{o.description}</p>
              </td>
              <td className={td}>
                <StatusBadge status={o.status} />
                <input
                  type="text"
                  value={notes[o.id] ?? o.adminNote ?? ""}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [o.id]: e.target.value }))}
                  placeholder="Optional note to sponsor..."
                  className="mt-2 w-full rounded-input border border-charcoal-200 px-2.5 py-1.5 text-xs"
                />
              </td>
              <td className={td}>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewSponsorOfferAction(o.id, "approve", notes[o.id], o.updatedAt), "Offer approved.")}>
                    Approve
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuMessageSquare} disabled={pending} onClick={() => run(() => adminReviewSponsorOfferAction(o.id, "discuss", notes[o.id], o.updatedAt), "Marked for discussion.")}>
                    Discuss
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={pending} onClick={() => confirmRun(`Reject offer "${o.title}"?`, () => adminReviewSponsorOfferAction(o.id, "reject", notes[o.id], o.updatedAt), "Offer rejected.")}>
                    Reject
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={() => confirmRun(`Delete offer "${o.title}" permanently?`, () => adminDeleteSponsorOfferAction(o.id), "Offer deleted.")}>
                    Delete
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </AdminTable>
      </Panel>

      <Panel title={`Sponsor Giveaways & Runner Perks (${sponsorSubmissions.giveaways.length})`}>
        <AdminTable
          columns={["Sponsor", "Giveaway Details", "Status & Note", "Actions"]}
          isEmpty={sponsorSubmissions.giveaways.length === 0}
          empty="No sponsor giveaways submitted yet."
          caption="Sponsor giveaways"
        >
          {sponsorSubmissions.giveaways.map((g) => (
            <tr key={g.id}>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{g.brandName}</p>
                <p className="text-xs text-charcoal-500">{g.tierInterest} • {g.contact.email}</p>
              </td>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{g.title}</p>
                <p className="text-xs text-charcoal-600">
                  [{g.distributionChannel}] Qty: {g.quantity}
                  {g.targetAudience ? ` • For: ${g.targetAudience}` : ""}
                  {g.couponCode ? ` • Code: ${g.couponCode}` : ""}
                </p>
                <p className="mt-1 text-xs text-charcoal-700">{g.description}</p>
              </td>
              <td className={td}>
                <StatusBadge status={g.status} />
                <input
                  type="text"
                  value={notes[g.id] ?? g.adminNote ?? ""}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [g.id]: e.target.value }))}
                  placeholder="Optional note to sponsor..."
                  className="mt-2 w-full rounded-input border border-charcoal-200 px-2.5 py-1.5 text-xs"
                />
              </td>
              <td className={td}>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewSponsorGiveawayAction(g.id, "approve", notes[g.id], true, g.updatedAt), "Giveaway approved.")}>
                    Approve
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuMessageSquare} disabled={pending} onClick={() => run(() => adminReviewSponsorGiveawayAction(g.id, "discuss", notes[g.id], undefined, g.updatedAt), "Marked for discussion.")}>
                    Discuss
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={pending} onClick={() => confirmRun(`Reject giveaway "${g.title}"?`, () => adminReviewSponsorGiveawayAction(g.id, "reject", notes[g.id], undefined, g.updatedAt), "Giveaway rejected.")}>
                    Reject
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={() => confirmRun(`Delete giveaway "${g.title}" permanently?`, () => adminDeleteSponsorGiveawayAction(g.id), "Giveaway deleted.")}>
                    Delete
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </AdminTable>
      </Panel>
    </div>
  );
}

function renderPartnerView(
  tab: PartnerTab | "sponsors" | "teams" | "hotels" | "tourism" | "schools" | "corporates",
  applications: ApiAdminApplications,
  appeals: ApiQuotaAppeal[],
  sponsorSubmissions: ApiAdminSponsorSubmissions,
) {
  switch (tab) {
    case "all":
      return (
        <div className="space-y-6">
          <ApplicationsPanel applications={applications} types={["corporate", "school", "sponsor", "vendor", "tourism"]} title="All partner & group accounts" defaultStatus="all" />
          <QuotaAppealsPanel appeals={appeals} types={["corporate", "school"]} />
          <SponsorSubmissionsAdminPanel sponsorSubmissions={sponsorSubmissions} />
        </div>
      );
    case "sponsors":
      return (
        <div className="space-y-6">
          <ApplicationsPanel applications={applications} types={["sponsor"]} title="Sponsor directory" defaultStatus="all" />
          <SponsorSubmissionsAdminPanel sponsorSubmissions={sponsorSubmissions} />
        </div>
      );
    case "vendors":
      // Full vendor workflow (compliance, stalls, payments) lives in /admin/vendors, /admin/expo-stalls, /admin/stall-payments.
      return <ApplicationsPanel applications={applications} types={["vendor"]} title="Vendor directory" defaultStatus="all" />;
    case "hotels":
      return <ApplicationsPanel applications={applications} types={["tourism"]} filterRow={(_, r) => isHotel(r)} title="Hotel partners" defaultStatus="all" />;
    case "tourism":
      return <ApplicationsPanel applications={applications} types={["tourism"]} title="Tourism & Hotel partners" defaultStatus="all" />;
    case "teams":
      return (
        <div className="space-y-6">
          <TeamsDirectoryPanel teams={applications.teams ?? []} />
          <QuotaAppealsPanel appeals={appeals} types={["team"]} />
        </div>
      );
    case "schools":
      return (
        <div className="space-y-6">
          <ApplicationsPanel applications={applications} types={["school"]} title="School directory" defaultStatus="all" />
          <QuotaAppealsPanel appeals={appeals} types={["school"]} />
        </div>
      );
    case "corporates":
      return (
        <div className="space-y-6">
          <ApplicationsPanel applications={applications} types={["corporate"]} title="Corporate directory" defaultStatus="all" />
          <QuotaAppealsPanel appeals={appeals} types={["corporate"]} />
        </div>
      );
  }
}

/** Unified Partners & Groups view (and direct category routes). */
export function PartnerSection({
  slug,
  applications,
  appeals,
  sponsorSubmissions = { offers: [], giveaways: [] },
}: {
  slug: "partners" | "sponsors" | "teams" | "hotels" | "tourism" | "schools" | "corporates";
  applications: ApiAdminApplications;
  appeals: ApiQuotaAppeal[];
  sponsorSubmissions?: ApiAdminSponsorSubmissions;
}) {
  const [tab, setTab] = useState<PartnerTab>("all");
  if (slug !== "partners") return renderPartnerView(slug, applications, appeals, sponsorSubmissions);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by partner type">
        {PARTNER_TABS.map(([value, label]) => (
          <ChoiceChip key={value} selected={tab === value} onClick={() => setTab(value)}>
            {label}
          </ChoiceChip>
        ))}
      </div>
      {renderPartnerView(tab, applications, appeals, sponsorSubmissions)}
    </div>
  );
}

function TeamsDirectoryPanel({ teams }: { teams: NonNullable<ApiAdminApplications["teams"]> }) {
  const [search, setSearch] = useState("");
  const shown = teams.filter((t) =>
    matches(
      search,
      String(t.teamName ?? ""),
      String(t.teamJoinCode ?? ""),
      String(t.city ?? ""),
      String(t.clubAffiliation ?? ""),
      t.contact.fullName,
      t.contact.email,
      t.contact.phone ?? "",
    ),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-barlow text-xl font-bold text-charcoal-900">Teams &amp; Running Clubs ({teams.length})</h3>
      </div>
      <Toolbar search={search} onSearch={setSearch} placeholder="Search team name, join code, city, captain..." />
      <AdminTable
        caption="Teams & running clubs"
        columns={["Team / Club", "Captain / Contact", "Join Code", "Quota", "Status"]}
        empty="No teams registered yet."
        isEmpty={shown.length === 0}
      >
        {shown.map((t) => (
          <tr key={t.id} className="hover:bg-charcoal-50/70">
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{String(t.teamName ?? "Running Club")}</p>
              <p className="text-xs text-charcoal-500">
                {[String(t.city ?? ""), String(t.clubAffiliation ?? "")].filter(Boolean).join(" • ") || "Independent"}
              </p>
            </td>
            <td className={td}>
              <PersonCell name={t.contact.fullName} src={t.contact.avatarUrl}>
                <p className="font-medium text-charcoal-900">{t.contact.fullName}</p>
                <p className="text-xs text-charcoal-500">{[t.contact.email, t.contact.phone].filter(Boolean).join(" | ")}</p>
              </PersonCell>
            </td>
            <td className={`${td} font-mono text-xs font-semibold text-charcoal-800`}>{String(t.teamJoinCode ?? "—")}</td>
            <td className={`${td} text-xs text-charcoal-700`}>
              {String(t.maxRunnerQuota ?? 50)} max runners
              {t.estimatedMembers ? <p className="text-charcoal-400">Est. {String(t.estimatedMembers)}</p> : null}
            </td>
            <td className={td}>
              <StatusBadge status={t.status} />
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}

/** Influencer applications. Rejecting also suspends the creator's account (backend rule). */
export function InfluencersSection({ influencers }: { influencers: AdminInfluencer[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [search, setSearch] = useState("");
  const rows = influencers.filter((i) => matches(search, i.fullName, i.email, i.primaryPlatform, String(i.stageName ?? "")));

  return (
    <div className="space-y-3">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search creator, email, platform..." />
      <AdminTable columns={["Creator", "Platform", "Followers", "Status", "Actions"]} isEmpty={rows.length === 0} empty="No influencer applications yet." caption="Influencers">
        {rows.map((inf) => {
          const status = inf.status ?? "pending";
          return (
            <tr key={inf.id}>
              <td className={td}>
                <PersonCell name={inf.fullName} src={inf.avatarUrl}>
                  <p className="font-semibold text-charcoal-900">
                    {inf.fullName}
                    {inf.stageName ? <span className="font-normal text-charcoal-500"> ({String(inf.stageName)})</span> : null}
                  </p>
                  <p className="text-xs text-charcoal-500">{inf.email}</p>
                </PersonCell>
              </td>
              <td className={`${td} text-xs`}>
                {inf.primaryPlatform}
                {inf.profileUrl ? (
                  <>
                    <br />
                    <a href={String(inf.profileUrl)} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-red hover:underline">
                      Profile
                    </a>
                  </>
                ) : null}
              </td>
              <td className={`${td} text-xs`}>{inf.followerCount}</td>
              <td className={td}>
                <StatusBadge status={status} />
              </td>
              <td className={td}>
                {status === "pending" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewInfluencerAction(inf.id, "approve"), `${inf.fullName} approved.`)}>
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={LuX}
                      disabled={pending}
                      onClick={() =>
                        confirmRun(`Reject ${inf.fullName}? Their account will be suspended.`, () => adminReviewInfluencerAction(inf.id, "reject"), `${inf.fullName} rejected.`)
                      }
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </td>
            </tr>
          );
        })}
      </AdminTable>
    </div>
  );
}
