import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResultsAdminView } from "@/components/admin/content/ResultsAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Results | Admin | Rajgir Marathon" };

const STATUSES = ["FINISHED", "DNF", "DNS", "DSQ"];

/**
 * Race results hub: leaderboards & timing sheets, race-day photos, and race-day videos.
 * Staff-only (admin/layout.tsx), and the API checks the role again.
 */
export default async function ResultsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; race?: string; q?: string; status?: string; page?: string }>;
}) {
  await requireUser("/admin/results");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const params = await searchParams;
  const tab = params.tab === "photos" ? "photos" : params.tab === "videos" ? "videos" : "leaderboards";

  const [racesRes, albumsRes, videosRes] = await Promise.all([
    api.adminContent.races(ctx),
    tab === "photos" ? api.adminContent.albums(ctx, "RACE_DAY") : null,
    tab === "videos" ? api.adminContent.videos(ctx, "RACE_DAY") : null,
  ]);
  const races = racesRes.success ? (racesRes.data ?? []) : [];
  const timed = races.filter((r) => r.isTimed);
  const race = timed.find((r) => r.id === params.race) ?? timed[0] ?? null;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 60) : "";
  const status = STATUSES.find((s) => s === params.status) ?? "";
  const page = Math.min(Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1), 1000);
  const listRes =
    tab === "leaderboards" && race
      ? await api.adminContent.results(race.id, { q: q || undefined, status: status || undefined, page }, ctx)
      : null;

  return (
    <ResultsAdminView
      tab={tab}
      races={timed}
      allRaces={races.map((r) => ({ id: r.id, label: `${r.distance} · ${r.title}` }))}
      race={race}
      list={listRes?.success ? (listRes.data ?? null) : null}
      albums={albumsRes?.success ? (albumsRes.data ?? []) : []}
      videos={videosRes?.success ? (videosRes.data ?? []) : []}
      error={!racesRes.success ? (racesRes.error ?? "Could not load the races.") : listRes && !listRes.success ? (listRes.error ?? "Could not load the results.") : null}
      query={q}
      status={status}
    />
  );
}
