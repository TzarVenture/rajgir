import { LuBuilding2, LuReceipt, LuShieldCheck, LuUsers } from "react-icons/lu";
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
  title: "Corporate Delegation Dashboard | Rajgir Marathon 2027",
};

export default async function CorporateOverviewPage() {
  const data = await requireGroupDashboard("CORPORATE_MANAGER");
  const p = data.profile;
  const badge = orgStatusBadge(data.accountStatus, p.status);

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">Corporate Wellness Delegation</Badge>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </>
        }
        title={String(p.companyName ?? "Corporate Delegation")}
        subtitle={`Manager: ${data.identity.fullName} (${String(p.designation ?? "HR / Admin")}) • ${data.identity.email}`}
      />

      {!p.gstin ? (
        <Notice tone="warning" title="GSTIN not added yet">
          Add your company GSTIN in Company Profile if you require GST-compliant corporate tax invoices.
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Employees Registered" value={String(data.quota.used)} hint={`${data.quota.remaining} slots remaining`} icon={LuUsers} />
        <StatCard label="Planned Passes" value={String(p.estimatedPasses ?? "—")} hint="Requested at onboarding" icon={LuBuilding2} />
        <StatCard label="GSTIN" value={String(p.gstin || "Not provided")} hint="For corporate tax invoice" icon={LuReceipt} />
        <StatCard
          label="Quota Appeal"
          value={data.quota.appealStatus === "NONE" ? "Standard (50)" : data.quota.appealStatus}
          hint="50+ runner requests"
          icon={LuShieldCheck}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProgressBarCard
          title="Employee Quota Utilization"
          value={data.quota.used}
          max={data.quota.maxRunnerQuota}
          color="#1f4fb5"
          subtitle="Track registered employees against your approved quota"
        />

        <MiniDonutChart
          title="Delegation Quota Split"
          centerLabel="Slots"
          data={[
            { label: "Registered employees", value: data.quota.used, color: "#1f4fb5" },
            { label: "Available slots", value: data.quota.remaining, color: "#e6e6eb" },
          ]}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Employee Roster", description: "Add employees manually or via Excel", href: "/dashboard/corporate/roster" },
          { label: "GST & Billing", description: "Manage invoices & billing status", href: "/dashboard/corporate/billing" },
          { label: "Company Communities", description: "Engage participating employees", href: "/dashboard/communities" },
          { label: "Company Profile", description: "Update GSTIN & contact info", href: "/dashboard/corporate/profile" },
        ]}
      />

      <SectionCard title="Corporate Profile Summary">
        <DetailList
          rows={[
            { label: "Company Name", value: String(p.companyName ?? "—") },
            { label: "Official Email Domain", value: String(p.officialEmailDomain || "—") },
            { label: "Coordinator Designation", value: String(p.designation || "—") },
            { label: "CSR Focus", value: String(p.csrFocus || "Employee Wellness") },
          ]}
        />
      </SectionCard>
    </div>
  );
}
