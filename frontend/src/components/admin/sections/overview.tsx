"use client";

import Link from "next/link";
import { LuActivity, LuArrowRight, LuDownload, LuShieldCheck, LuSiren, LuUsers } from "react-icons/lu";
import type { ApiAdminOverview, ApiAuditLog, ApiExpoStall, ApiRunnerRegistration } from "@/lib/api";
import { Badge, Button, Notice, StatCard } from "@/components/ui";
import { Panel, formatDateTime, formatINR } from "@/components/admin/shared";
import { downloadRunnersWorkbook, downloadTshirtWorkbook } from "@/components/admin/exports";
import {
  ActivityTimeline,
  MiniBarChart,
  MiniDonutChart,
  ProgressBarCard,
  QuickActionsCard,
} from "@/components/dashboard/overview/OverviewWidgets";

const istDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "";
export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Registrations created today (India time). */
export function registeredToday(runners: ApiRunnerRegistration[]) {
  const today = todayIST();
  return runners.filter((r) => istDay(r.createdAt) === today);
}

/** Shown when the registrations list is capped below the real total, so sums would be partial. */
function PartialNotice({ overview, runners }: { overview: ApiAdminOverview; runners: ApiRunnerRegistration[] }) {
  if (runners.length >= overview.totalRunners) return null;
  return (
    <Notice tone="warning">
      Showing calculations for the latest {runners.length} of {overview.totalRunners} registrations. Totals at the top are exact.
    </Notice>
  );
}

function KpiRow({ overview, runners }: { overview: ApiAdminOverview; runners: ApiRunnerRegistration[] }) {
  const today = registeredToday(runners);
  const todaysRevenue = today.reduce((s, r) => s + (r.netAmount ?? 0), 0);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard label="Total runners" value={String(overview.totalRunners)} hint={`${today.length} registered today`} icon={LuUsers} />
      <StatCard label="Net revenue" value={formatINR(overview.totalRevenue)} hint={`${formatINR(todaysRevenue)} today`} icon={LuActivity} />
      <StatCard
        label="Kits collected"
        value={String(overview.kitsCollectedCount)}
        hint={`${Math.max(0, overview.totalRunners - overview.kitsCollectedCount)} still to collect`}
        icon={LuShieldCheck}
      />
      <StatCard label="Open incidents" value={String(overview.openIncidentsCount)} hint="Not yet resolved" icon={LuSiren} />
    </div>
  );
}

export function DashboardSection({
  overview,
  runners,
  auditLogs = [],
  stalls = [],
}: {
  overview: ApiAdminOverview;
  runners: ApiRunnerRegistration[];
  auditLogs?: ApiAuditLog[];
  stalls?: ApiExpoStall[];
}) {
  const attention = [
    { label: "Applications waiting for approval", count: overview.pendingApprovalsCount, href: "/admin/approvals" },
    { label: "50+ runner quota appeals", count: overview.pendingQuotaAppealsCount, href: "/admin/approvals" },
    { label: "Open incidents and SOS alerts", count: overview.openIncidentsCount, href: "/admin/live-race" },
    { label: "Kits not yet collected", count: Math.max(0, overview.totalRunners - overview.kitsCollectedCount), href: "/admin/registrations" },
    { label: "Runners yet to choose a race", count: overview.runnersAwaitingRace ?? 0, href: "/admin/notifications" },
  ];

  const categoryColors = ["#e31b23", "#1f4fb5", "#137a45", "#c78a12", "#7c3aed", "#0f766e"];
  const categoryData = overview.categoryBreakdown.map((c, idx) => ({
    label: c.distance,
    value: c.count,
    color: categoryColors[idx % categoryColors.length],
    hint: overview.totalRunners > 0 ? `${Math.round((c.count / overview.totalRunners) * 100)}%` : "0%",
  }));

  const bibsAllotted = runners.filter((r) => Boolean(r.bibNumber)).length;
  const stallsAvailable = stalls.filter((s) => s.status === "AVAILABLE").length;
  const stallsAllocated = stalls.filter((s) => s.status === "ALLOCATED").length;
  const stallsDisabled = stalls.filter((s) => s.status === "DISABLED").length;

  const participantData = [
    { label: "Runners", value: overview.totalRunners, color: "#e31b23" },
    { label: "Volunteers", value: overview.totalVolunteers, color: "#1f4fb5" },
    { label: "Influencers", value: overview.totalInfluencers, color: "#c78a12" },
    { label: "Groups & Partners", value: overview.totalGroups, color: "#137a45" },
  ];

  const recentActivity = auditLogs.slice(0, 6).map((log) => ({
    id: log.id,
    title: log.summary,
    meta: `${log.actorEmail} • ${formatDateTime(log.createdAt)}`,
    badge: log.targetType,
  }));

  return (
    <div className="space-y-6">
      <QuickActionsCard
        title="Quick Actions"
        actions={[
          { label: "Manage Runners", description: "Registrations, bibs & late-entry appeals", href: "/admin/registrations" },
          { label: "Manage Vendors", description: "Approvals, FSSAI & stall inventory", href: "/admin/vendors" },
          { label: "Manage Sponsors", description: "Brands, offers & giveaways", href: "/admin/sponsors" },
          { label: "Send Broadcast", description: "Notify runners, volunteers or partners", href: "/admin/notifications" },
        ]}
      />

      <KpiRow overview={overview} runners={runners} />

      <div className="grid gap-4 md:grid-cols-3">
        <ProgressBarCard
          title="Kit Collection Progress"
          value={overview.kitsCollectedCount}
          max={Math.max(1, overview.totalRunners)}
          color="#137a45"
          subtitle="Race-day kits checked out to runners"
        />
        <ProgressBarCard
          title="Bibs Allotted (Loaded Batch)"
          value={bibsAllotted}
          max={Math.max(1, runners.length)}
          color="#1f4fb5"
          subtitle={`Out of ${runners.length} loaded registrations`}
        />
        <ProgressBarCard
          title="Expo Stalls Acquired"
          value={stallsAllocated}
          max={Math.max(1, stalls.length)}
          color="#c78a12"
          subtitle={stalls.length ? `${stallsAvailable} available • ${stallsDisabled} disabled` : "No stalls released yet"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MiniBarChart
          title="Registrations by Race Category"
          data={categoryData}
          emptyText="No race registrations recorded yet."
        />
        <MiniDonutChart
          title="Platform Participants"
          data={participantData}
          centerLabel="Total"
          emptyText="No participants registered yet."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Needs attention">
          <ul className="divide-y divide-charcoal-100">
            {attention.map((a) => (
              <li key={a.label}>
                <Link href={a.href} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-charcoal-50">
                  <span className="text-charcoal-800">{a.label}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone={a.count > 0 ? "warning" : "success"}>{a.count}</Badge>
                    <LuArrowRight className="h-4 w-4 text-charcoal-400" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <ActivityTimeline
          title="Recent Platform Activity"
          items={recentActivity}
          emptyText="No recent admin activity logged yet."
        />
      </div>
    </div>
  );
}

export function ReportsSection({ overview, runners }: { overview: ApiAdminOverview; runners: ApiRunnerRegistration[] }) {
  const reports = [
    {
      title: "Master runner list",
      detail: "Every registration with bib, contact, category, T-shirt, amount and kit status.",
      onClick: () => downloadRunnersWorkbook(runners, "rajgir_marathon_runners.xlsx"),
    },
    {
      title: "T-shirt size summary",
      detail: "Count per size, for kit procurement.",
      onClick: () => downloadTshirtWorkbook(overview),
    },
    {
      title: "Kits still to collect",
      detail: "Runners who have not collected their race kit yet.",
      onClick: () => downloadRunnersWorkbook(runners.filter((r) => !r.kitCollectedAt), "rajgir_marathon_kits_pending.xlsx"),
    },
  ];
  return (
    <div className="space-y-4">
      <PartialNotice overview={overview} runners={runners} />
      <div className="grid gap-4 md:grid-cols-3">
        {reports.map((r) => (
          <Panel key={r.title} title={r.title}>
            <div className="space-y-4 p-5">
              <p className="text-sm text-charcoal-600">{r.detail}</p>
              <Button type="button" size="sm" variant="secondary" icon={LuDownload} onClick={r.onClick}>
                Download .xlsx
              </Button>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
