import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminStations } from "@/components/volunteerOps/AdminStations";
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
  const res = await api.admin.volunteerStations(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Volunteer Stations"
        subtitle="Every place volunteers are posted, how many it needs at one time, and how many places are taken per race."
      />
      {res.success && res.data ? (
        <AdminStations stations={res.data.stations} />
      ) : (
        <Notice tone="error" title="Stations could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
