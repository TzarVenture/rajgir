import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminStations } from "@/components/volunteerOps/AdminStations";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Volunteer Stations | Admin | Rajgir Marathon",
};

export default async function VolunteerStationsPage() {
  await requireUser("/admin/volunteer-stations");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const [res, vols] = await Promise.all([
    api.admin.volunteerStations(ctx),
    api.admin.volunteerList({ status: "approved", limit: 200 }, ctx),
  ]);

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Volunteers"
        subtitle="Create stations and assign approved volunteers directly from each station's dropdown."
      />
      <AdminVolunteerTabs active="stations" />
      {res.success && res.data ? (
        <AdminStations
          stations={res.data.stations}
          volunteers={vols.success && vols.data ? vols.data.volunteers : []}
          races={res.data.races ?? []}
        />
      ) : (
        <Notice tone="error" title="Stations could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
