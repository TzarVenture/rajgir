import type { Metadata } from "next";
import { EmptyNote, Pager, PublicPage, pageParam } from "@/components/content/PublicPage";
import { VideoGrid } from "@/components/content/VideoGrid";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Videos | Media | Rajgir Marathon 2027",
  description: "Highlights, promotional films and coverage of the Rajgir Marathon.",
};

export default async function MediaVideosPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageParam((await searchParams).page);
  const res = await api.content.videos("EVENT", page);
  const data = res.success ? res.data : null;

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Media", href: "/media" }, { label: "Videos" }]} title="Videos" description="Highlights and films from the Rajgir Marathon." wide>
      {!data ? (
        <EmptyNote>Videos could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : data.items.length === 0 ? (
        <EmptyNote>Videos will appear here soon.</EmptyNote>
      ) : (
        <>
          <VideoGrid videos={data.items} />
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => (p > 1 ? `/media/videos?page=${p}` : "/media/videos")} />
        </>
      )}
    </PublicPage>
  );
}
