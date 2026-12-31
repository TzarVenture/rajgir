import { LuGraduationCap, LuMapPin, LuShieldCheck, LuUsers } from "react-icons/lu";
import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import {
  MiniDonutChart,
  ProgressBarCard,
  QuickActionsCard,
} from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, Notice, StatCard } from "@/components/ui";
import { orgStatusBadge } from "@/lib/groupStatusBadge";

export const metadata = {
  title: "School & College Dashboard | Rajgir Marathon 2027",
};

export default async function SchoolOverviewPage() {
  const data = await requireGroupDashboard("SCHOOL_COORDINATOR");
  const p = data.profile;
  const badge = orgStatusBadge(data.accountStatus, p.status);

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">School / College Contingent</Badge>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </>
        }
        title={String(p.schoolName ?? "School Contingent")}
        subtitle={`Coordinator: ${data.identity.fullName} • ${data.identity.email}`}
      />

      {!p.parentalConsentAgreed ? (
        <Notice tone="warning" title="Parental consent pending">
          Complete the Consent &amp; Compliance verification for minor student runners before race day.
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Students Registered" value={String(data.quota.used)} hint={`${data.quota.remaining} slots remaining`} icon={LuUsers} />
        <StatCard label="Planned Contingent" value={String(p.estimatedStudents ?? "—")} hint={String(p.boardAffiliation ?? "CBSE / ICSE / State")} icon={LuGraduationCap} />
        <StatCard label="City" value={String(p.city ?? "Rajgir")} hint="Institution location" icon={LuMapPin} />
        <StatCard label="Parental Consent" value={p.parentalConsentAgreed ? "Verified" : "Pending"} hint="Required for minor runners" icon={LuShieldCheck} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProgressBarCard
          title="Student Quota Utilization"
          value={data.quota.used}
          max={data.quota.maxRunnerQuota}
          color="#137a45"
          subtitle="Track registered students against your approved quota"
        />

        <MiniDonutChart
          title="Contingent Quota Split"
          centerLabel="Slots"
          data={[
            { label: "Registered students", value: data.quota.used, color: "#137a45" },
            { label: "Available slots", value: data.quota.remaining, color: "#e6e6eb" },
          ]}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Student Roster", description: "Add students manually or via Excel", href: "/dashboard/school/roster" },
          { label: "Consent & Compliance", description: "Review minor runner consents", href: "/dashboard/school/compliance" },
          { label: "School Communities", description: "Manage student run groups", href: "/dashboard/communities" },
          { label: "School Profile", description: "Update institution details", href: "/dashboard/school/profile" },
        ]}
      />

      <SectionCard title="Institution Details">
        <DetailList
          rows={[
            { label: "School / College Name", value: String(p.schoolName ?? "—") },
            { label: "Board / University", value: String(p.boardAffiliation ?? "—") },
            { label: "Teacher In-Charge", value: `${String(p.teacherInCharge ?? "—")} (${String(p.teacherDesignation ?? "")})` },
            { label: "Quota Appeal Status", value: data.quota.appealStatus === "NONE" ? "Standard (50)" : data.quota.appealStatus },
          ]}
        />
      </SectionCard>
    </div>
  );
}
