import type { Metadata } from "next";
import Link from "next/link";
import { LuArrowRight, LuAward, LuCamera, LuTrophy, LuVideo } from "react-icons/lu";
import { AlbumGrid } from "@/components/content/MediaCards";
import { EmptyNote, PublicPage, SectionHeading } from "@/components/content/PublicPage";
import { RaceCards, ResultSearchForm } from "@/components/content/ResultsTable";
import { VideoGrid } from "@/components/content/VideoGrid";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/content/format";
import { EVENT } from "@/lib/event";

export const metadata: Metadata = {
  title: "Results | Rajgir Marathon 2027",
  description: "Official leaderboards, finisher certificates, race photos and highlight videos.",
};

const SECTIONS = [
  { href: "/results/leaderboards", title: "Leaderboards", description: "Overall, gender and age-group rankings.", Icon: LuTrophy },
  { href: "/results/certificates", title: "Certificates", description: "Find your result and print your certificate.", Icon: LuAward },
  { href: "/results/photos", title: "Race Photos", description: "Find your race-day photos by bib number.", Icon: LuCamera },
  { href: "/results/videos", title: "Race Videos", description: "Finish-line and highlight videos.", Icon: LuVideo },
] as const;

/** Results hub: published races, runner search, and race-day photos and videos. All published from the admin console. */
export default async function ResultsPage() {
  const res = await api.content.results();
  const data = res.success ? res.data : null;

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Results" }]}
      title="Results"
      description="Official leaderboards, finisher certificates, race photos and highlight videos."
      action={<ResultSearchForm action="/results/certificates" placeholder="Find a runner by name or bib" />}
      wide
    >
      <nav aria-label="Results sections" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SECTIONS.map(({ href, title, description, Icon }) => (
          <Link key={href} href={href} className="group flex items-start gap-3 rounded-card border border-charcoal-200 bg-white p-4 shadow-2xs transition hover:border-brand-red/40">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-red/10 text-brand-red">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1 font-bold text-charcoal-900 group-hover:text-brand-red">
                {title}
                <LuArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <span className="mt-0.5 hidden text-xs text-charcoal-600 sm:block">{description}</span>
            </span>
          </Link>
        ))}
      </nav>

      <section className="space-y-4">
        <SectionHeading title="Race results" href="/results/leaderboards" linkLabel="All leaderboards" />
        {!data ? (
          <EmptyNote>Results could not be loaded right now. Please try again in a moment.</EmptyNote>
        ) : data.races.length === 0 ? (
          <EmptyNote>Official results are published here after race day ({formatDate(EVENT.raceDate)}).</EmptyNote>
        ) : (
          <RaceCards races={data.races} />
        )}
      </section>

      {data && data.albums.length > 0 ? (
        <section className="space-y-4">
          <SectionHeading title="Race-day photos" href="/results/photos" />
          <AlbumGrid albums={data.albums} basePath="/results/photos" />
        </section>
      ) : null}

      {data && data.videos.length > 0 ? (
        <section className="space-y-4">
          <SectionHeading title="Race videos" href="/results/videos" />
          <VideoGrid videos={data.videos} />
        </section>
      ) : null}
    </PublicPage>
  );
}
