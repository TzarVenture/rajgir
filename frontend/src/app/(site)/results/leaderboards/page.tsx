import type { Metadata } from "next";
import { EmptyNote, PublicPage } from "@/components/content/PublicPage";
import { RaceCards } from "@/components/content/ResultsTable";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/content/format";
import { EVENT } from "@/lib/event";

export const metadata: Metadata = {
  title: "Leaderboards | Results | Rajgir Marathon 2027",
  description: "Official overall, gender and age-group rankings for every race.",
};

export default async function LeaderboardsPage() {
  const res = await api.content.results();
  const races = res.success ? (res.data?.races ?? []) : null;

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Leaderboards" }]} title="Leaderboards" description="Official results by race: overall, gender and age-group rankings.">
      {races === null ? (
        <EmptyNote>Results could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : races.length === 0 ? (
        <EmptyNote>Official results are published here after race day ({formatDate(EVENT.raceDate)}).</EmptyNote>
      ) : (
        <RaceCards races={races} />
      )}
    </PublicPage>
  );
}
