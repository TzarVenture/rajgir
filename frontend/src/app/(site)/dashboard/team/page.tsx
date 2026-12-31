import { LuHash, LuMapPin, LuShieldCheck, LuUsers } from "react-icons/lu";
import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import {
  MiniDonutChart,
  ProgressBarCard,
  QuickActionsCard,
} from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, StatCard } from "@/components/ui";
import { orgStatusBadge } from "@/lib/groupStatusBadge";

export const metadata = {
  title: "Team & Running Club Dashboard | Rajgir Marathon 2027",
};

export default async function TeamOverviewPage() {
  const data = await requireGroupDashboard("TEAM_CAPTAIN");
  const p = data.profile;
  const est = Number(p.estimatedMembers) || 0;
  const badge = orgStatusBadge(data.accountStatus, p.status);

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">Running Club / Team Captain</Badge>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </>
        }
        title={String(p.teamName ?? "Your Running Club")}
        subtitle={`Captain: ${data.identity.fullName} • ${data.identity.email} • ${data.identity.phone || "No phone"}`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Team Join Code" value={String(p.teamJoinCode ?? "—")} hint="Share with self-registering runners" icon={LuHash} />
        <StatCard label="Runners Registered" value={`${data.quota.used}`} hint={`${data.quota.remaining} slots left`} icon={LuUsers} />
        <StatCard label="City" value={String(p.city ?? "Rajgir")} hint="Home club base" icon={LuMapPin} />
        <StatCard
          label="Quota Appeal"
          value={data.quota.appealStatus === "NONE" ? "Standard (50)" : data.quota.appealStatus}
          hint={data.quota.appealRequestedQuota ? `Requested: ${data.quota.appealRequestedQuota}` : "Default limit"}
          icon={LuShieldCheck}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProgressBarCard
          title="Squad Quota Utilization"
          value={data.quota.used}
          max={data.quota.maxRunnerQuota}
          color="#e31b23"
          subtitle={est > 0 ? `Target contingent size: ${est} members` : "Add runners from the Squad Roster tab"}
        />

        <MiniDonutChart
          title="Quota Breakdown"
          centerLabel="Slots"
          data={[
            { label: "Registered runners", value: data.quota.used, color: "#e31b23" },
            { label: "Remaining slots", value: data.quota.remaining, color: "#e6e6eb" },
          ]}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Manage Squad Roster", description: "Add or track runners in your club", href: "/dashboard/team/roster" },
          { label: "Club Communities", description: "Coordinate runs & chats", href: "/dashboard/communities" },
          { label: "Club Profile", description: "Update club details & photo", href: "/dashboard/team/profile" },
          { label: "Notifications", description: "View alerts & broadcasts", href: "/dashboard/notifications" },
        ]}
      />

      <SectionCard title="Club Details">
        <DetailList
          rows={[
            { label: "Team / Club Name", value: String(p.teamName ?? "—") },
            { label: "Affiliation", value: String(p.clubAffiliation || "Independent") },
            { label: "Team Join Code", value: String(p.teamJoinCode ?? "—") },
            { label: "Estimated Members", value: String(p.estimatedMembers ?? "—") },
          ]}
        />
      </SectionCard>
    </div>
  );
}
