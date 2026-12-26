import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminRoster } from "@/components/volunteerOps/AdminRoster";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { nowMs } from "@/lib/event";

export const metadata: Metadata = {
  title: "Race-day Roster | Admin | Rajgir Marathon",
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function VolunteerRosterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireUser("/admin/volunteer-roster");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.day)) ? one(sp.day) : undefined;
  const res = await api.admin.volunteerRoster(
    {
      day,
      stationId: UUID.test(one(sp.stationId)) ? one(sp.stationId) : undefined,
      raceCategoryId: UUID.test(one(sp.raceCategoryId)) ? one(sp.raceCategoryId) : undefined,
    },
    ctx,
  );

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Volunteers"
        subtitle="Track race-day check-ins, breaks, late arrivals, and send announcements by station."
      />
      <AdminVolunteerTabs active="roster" />
      {res.success && res.data ? (
        <AdminRoster data={res.data} now={nowMs()} />
      ) : (
        <Notice tone="error" title="The roster could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
