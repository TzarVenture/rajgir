import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminVolunteerList } from "@/components/volunteerOps/AdminVolunteerList";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Volunteers | Admin | Rajgir Marathon",
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminVolunteersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireUser("/admin/volunteers");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const offset = Math.max(0, Number.parseInt(one(sp.offset), 10) || 0);
  const [list, stations] = await Promise.all([
    api.admin.volunteerList(
      {
        q: one(sp.q).slice(0, 80) || undefined,
        status: one(sp.status) || undefined,
        view: one(sp.view) || undefined,
        stationId: UUID.test(one(sp.stationId)) ? one(sp.stationId) : undefined,
        raceCategoryId: UUID.test(one(sp.raceCategoryId)) ? one(sp.raceCategoryId) : undefined,
        limit: 50,
        offset,
      },
      ctx,
    ),
    api.admin.volunteerStations(ctx),
  ]);

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Volunteers"
        subtitle="Approve applications, manage stations and staffing, and track race-day attendance in one place."
      />
      <AdminVolunteerTabs active="people" />
      {list.success && list.data ? (
        <AdminVolunteerList
          data={list.data}
          stations={(stations.data?.stations ?? []).filter((s) => s.isActive)}
          races={stations.data?.races ?? []}
        />
      ) : (
        <Notice tone="error" title="Volunteers could not be loaded">
          {list.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
