import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminSetupPanels } from "@/components/volunteerOps/AdminSetupPanels";
import { AdminStations } from "@/components/volunteerOps/AdminStations";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Volunteer Setup & Stations | Admin | Rajgir Marathon",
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
        subtitle="Create reusable supervisors, shift timings, and duty stations once — then assign volunteers from dropdowns."
      />
      <AdminVolunteerTabs active="stations" />
      {res.success && res.data ? (
        <div className="grid gap-4 xl:grid-cols-3 xl:items-stretch">
          <div className="xl:col-span-2">
            <AdminSetupPanels
              supervisors={res.data.supervisors ?? []}
              shiftTemplates={res.data.shiftTemplates ?? []}
              stations={res.data.stations}
            />
          </div>
          <div className="xl:col-span-1">
            <AdminStations
              stations={res.data.stations}
              volunteers={vols.success && vols.data ? vols.data.volunteers : []}
              races={res.data.races ?? []}
              supervisors={res.data.supervisors ?? []}
              shiftTemplates={res.data.shiftTemplates ?? []}
            />
          </div>
        </div>
      ) : (
        <Notice tone="error" title="Stations could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
