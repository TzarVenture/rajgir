import type { Metadata } from "next";
import { EmptyNote, Pager, PublicPage, pageParam } from "@/components/content/PublicPage";
import { VideoGrid } from "@/components/content/VideoGrid";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Race Videos | Results | Rajgir Marathon 2027",
  description: "Finish-line and highlight videos from race day.",
};

export default async function RaceVideosPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageParam((await searchParams).page);
  const res = await api.content.videos("RACE_DAY", page);
  const data = res.success ? res.data : null;

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Race Videos" }]} title="Race Videos" description="Finish-line and highlight videos from race day." wide>
      {!data ? (
        <EmptyNote>Videos could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : data.items.length === 0 ? (
        <EmptyNote>Race-day videos will appear here after the race.</EmptyNote>
      ) : (
        <>
          <VideoGrid videos={data.items} />
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => (p > 1 ? `/results/videos?page=${p}` : "/results/videos")} />
        </>
      )}
    </PublicPage>
  );
}
