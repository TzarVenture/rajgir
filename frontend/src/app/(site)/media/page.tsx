import type { Metadata } from "next";
import Link from "next/link";
import { LuArrowRight, LuCamera, LuDownload, LuNewspaper, LuVideo } from "react-icons/lu";
import { AlbumGrid, PressList } from "@/components/content/MediaCards";
import { EmptyNote, PublicPage, SectionHeading } from "@/components/content/PublicPage";
import { VideoGrid } from "@/components/content/VideoGrid";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Media | Rajgir Marathon 2027",
  description: "Press releases, official event photography, highlight videos and the press kit.",
};

const SECTIONS = [
  { href: "/media/press-releases", title: "Press Releases", description: "Official announcements and organiser statements.", Icon: LuNewspaper },
  { href: "/media/photos", title: "Photos", description: "Official event photography.", Icon: LuCamera },
  { href: "/media/videos", title: "Videos", description: "Highlights and race-day films.", Icon: LuVideo },
  { href: "/media/downloads", title: "Press Kit", description: "Logos, fact sheets and photos for the press.", Icon: LuDownload },
] as const;

/** Media hub: the latest press releases, albums and videos, all published from the admin console. */
export default async function MediaPage() {
  const res = await api.content.media();
  const data = res.success ? res.data : null;
  const nothing = !data || (data.press.length === 0 && data.albums.length === 0 && data.videos.length === 0);

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Media" }]} title="Media" description="Official photography, highlight videos and press announcements from the Rajgir Marathon." wide>
      <nav aria-label="Media sections" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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

      {!res.success ? <EmptyNote>Media could not be loaded right now. Please try again in a moment.</EmptyNote> : nothing ? <EmptyNote>Photos, videos and press releases will appear here soon.</EmptyNote> : null}

      {data && data.press.length > 0 ? (
        <section className="space-y-4">
          <SectionHeading title="Latest news" href="/media/press-releases" />
          <PressList items={data.press} />
        </section>
      ) : null}

      {data && data.albums.length > 0 ? (
        <section className="space-y-4">
          <SectionHeading title="Photo albums" href="/media/photos" />
          <AlbumGrid albums={data.albums} basePath="/media/photos" />
        </section>
      ) : null}

      {data && data.videos.length > 0 ? (
        <section className="space-y-4">
          <SectionHeading title="Videos" href="/media/videos" />
          <VideoGrid videos={data.videos} />
        </section>
      ) : null}
    </PublicPage>
  );
}
