import type { Metadata } from "next";
import { AlbumGrid } from "@/components/content/MediaCards";
import { PhotoGallery } from "@/components/content/PhotoGallery";
import { EmptyNote, Pager, PublicPage, SectionHeading, pageParam } from "@/components/content/PublicPage";
import { ResultSearchForm } from "@/components/content/ResultsTable";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Race Photos | Results | Rajgir Marathon 2027",
  description: "Find your race-day photos by bib number, or browse the race-day albums.",
};

/** Race-day photos: search by bib (photos tagged by the organisers), then the race-day albums. */
export default async function RacePhotosPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const bib = typeof sp.q === "string" ? sp.q.trim().slice(0, 12) : "";
  const page = pageParam(sp.page);
  const [found, albums] = await Promise.all([bib ? api.content.photosByBib(bib) : null, api.content.albums("RACE_DAY", page)]);
  const data = albums.success ? albums.data : null;

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Race Photos" }]} title="Race Photos" description="Enter your bib number to find photos of you, or browse the albums." wide>
      <ResultSearchForm action="/results/photos" defaultValue={bib} placeholder="Your bib number" minLength={1} />

      {found ? (
        <section className="space-y-4">
          <SectionHeading title={`Photos for bib ${found.data?.bib ?? bib}`} />
          {!found.success ? (
            <EmptyNote>Search is not available right now. Please try again in a moment.</EmptyNote>
          ) : (found.data?.items.length ?? 0) === 0 ? (
            <EmptyNote>No photos are tagged with this bib yet. Photos are tagged over the days after the race; you can also browse the albums below.</EmptyNote>
          ) : (
            <PhotoGallery photos={found.data!.items} label={`Photos for bib ${found.data!.bib}`} />
          )}
        </section>
      ) : null}

      <section className="space-y-4">
        <SectionHeading title="Race-day albums" />
        {!data ? (
          <EmptyNote>Photos could not be loaded right now. Please try again in a moment.</EmptyNote>
        ) : data.items.length === 0 ? (
          <EmptyNote>Race-day photos will appear here after the race.</EmptyNote>
        ) : (
          <>
            <AlbumGrid albums={data.items} basePath="/results/photos" />
            <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => `/results/photos?${new URLSearchParams({ ...(bib ? { q: bib } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`} />
          </>
        )}
      </section>
    </PublicPage>
  );
}
