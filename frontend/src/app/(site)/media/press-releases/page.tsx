import type { Metadata } from "next";
import { PressList } from "@/components/content/MediaCards";
import { EmptyNote, Pager, PublicPage, pageParam } from "@/components/content/PublicPage";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Press Releases | Media | Rajgir Marathon 2027",
  description: "Official announcements, route updates and organiser statements from the Rajgir Marathon.",
};

export default async function PressReleasesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageParam((await searchParams).page);
  const res = await api.content.pressList(page);
  const data = res.success ? res.data : null;

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Media", href: "/media" }, { label: "Press Releases" }]}
      title="Press Releases"
      description="Official announcements and statements from the organisers."
    >
      {!data ? (
        <EmptyNote>Press releases could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : data.items.length === 0 ? (
        <EmptyNote>No press releases yet.</EmptyNote>
      ) : (
        <>
          <PressList items={data.items} />
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => (p > 1 ? `/media/press-releases?page=${p}` : "/media/press-releases")} />
        </>
      )}
    </PublicPage>
  );
}
