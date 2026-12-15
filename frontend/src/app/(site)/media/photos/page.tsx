import type { Metadata } from "next";
import Link from "next/link";
import { AlbumGrid } from "@/components/content/MediaCards";
import { EmptyNote, Pager, PublicPage, pageParam } from "@/components/content/PublicPage";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Photos | Media | Rajgir Marathon 2027",
  description: "Official event photography from the Rajgir Marathon.",
};

export default async function MediaPhotosPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageParam((await searchParams).page);
  const res = await api.content.albums("EVENT", page);
  const data = res.success ? res.data : null;

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Media", href: "/media" }, { label: "Photos" }]}
      title="Photos"
      description={
        <>
          Official event photography. Looking for your race-day photos? Search by bib on <Link className="font-semibold text-brand-red hover:underline" href="/results/photos">Race Photos</Link>.
        </>
      }
      wide
    >
      {!data ? (
        <EmptyNote>Photos could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : data.items.length === 0 ? (
        <EmptyNote>Photo albums will appear here soon.</EmptyNote>
      ) : (
        <>
          <AlbumGrid albums={data.items} basePath="/media/photos" />
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => (p > 1 ? `/media/photos?page=${p}` : "/media/photos")} />
        </>
      )}
    </PublicPage>
  );
}
