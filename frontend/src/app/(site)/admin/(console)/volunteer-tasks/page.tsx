import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminTasks } from "@/components/volunteerOps/AdminTasks";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Volunteer Tasks | Admin | Rajgir Marathon",
};

export default async function VolunteerTasksPage() {
  await requireUser("/admin/volunteer-tasks");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const [tasksRes, stationsRes, volsRes] = await Promise.all([
    api.admin.volunteerTasks({}, ctx),
    api.admin.volunteerStations(ctx),
    api.admin.volunteerList({ status: "approved", limit: 200 }, ctx),
  ]);

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Volunteers"
        subtitle="Assign tasks to volunteers or stations, and mark them done anytime on their behalf."
      />
      <AdminVolunteerTabs active="tasks" />
      {tasksRes.success && tasksRes.data ? (
        <AdminTasks
          tasks={tasksRes.data}
          stations={stationsRes.success && stationsRes.data ? stationsRes.data.stations : []}
          volunteers={volsRes.success && volsRes.data ? volsRes.data.volunteers : []}
        />
      ) : (
        <Notice tone="error" title="Tasks could not be loaded">
          {tasksRes.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
