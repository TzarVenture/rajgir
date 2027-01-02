import type { Metadata } from "next";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { MyPackageReports } from "@/components/tourism/MyPackageReports";
import { Notice, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "My Reports | Rajgir Marathon 2027",
};

/** Dedicated reports section shared by every portal role (Runner, Sponsor, Vendor, Tourism, Volunteer, Influencer, Team, School, Corporate). */
export default async function DashboardReportsPage() {
  await requireUser("/dashboard/reports");
  const ctx = await authContext();
  const res = ctx ? await api.tourism.myPackageReports(ctx).catch(() => null) : null;
  const reports = res?.success && res.data ? res.data : [];

  const total = reports.length;
  const open = reports.filter((r) => r.status === "OPEN").length;
  const resolved = reports.filter((r) => r.status === "RESOLVED").length;
  const dismissed = reports.filter((r) => r.status === "DISMISSED").length;

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="My Reports"
        subtitle="Track every report you have submitted across Rajgir Marathon, monitor admin review progress, and update or withdraw open reports."
      />

      {!res?.success ? (
        <Notice tone="warning" title="Your reports could not be loaded">
          {res?.error ?? "Please refresh the page in a moment."}
        </Notice>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Reports" value={total} />
        <StatCard label="Open / In Review" value={open} />
        <StatCard label="Resolved" value={resolved} />
        <StatCard label="Dismissed" value={dismissed} />
      </div>

      <MyPackageReports reports={reports} alwaysShow />
    </div>
  );
}
