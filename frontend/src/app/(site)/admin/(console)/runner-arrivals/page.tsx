import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RunnerArrivalsView } from "@/components/admin/raceDay/RunnerArrivalsView";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { Notice } from "@/components/ui";
import { api, type ApiArrivalFilter } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Runner Arrivals | Admin | Rajgir Marathon" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTERS: ApiArrivalFilter[] = ["all", "arrived", "missing"];

type Search = { race?: string; status?: string; q?: string; page?: string };

/** Who has reached the race venue on race day (GPS check-in or marked by staff). Staff-only (admin/layout.tsx and the API). */
export default async function RunnerArrivalsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("/admin/runner-arrivals");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const sp = await searchParams;
  const filter = {
    categoryId: sp.race && UUID.test(sp.race) ? sp.race : undefined,
    status: FILTERS.find((f) => f === sp.status) ?? "all",
    q: sp.q?.trim().slice(0, 80) || undefined,
    page: Math.max(1, Math.min(1000, Number.parseInt(sp.page ?? "1", 10) || 1)),
  };
  const res = await api.raceDay.arrivals(filter, ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Runner Arrivals"
        subtitle="Runners who reached their race venue on race day: checked in by phone GPS at the venue, or marked by staff."
      />
      {res.success && res.data ? (
        <RunnerArrivalsView data={res.data} filter={filter} />
      ) : (
        <Notice tone="error" title="Arrivals could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
