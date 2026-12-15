import type { Metadata } from "next";
import Link from "next/link";
import { LuArrowRight, LuCamera, LuDownload, LuNewspaper, LuSparkles, LuVideo } from "react-icons/lu";
import { CommunityGrid } from "@/components/content/CommunityGrid";
import { AlbumGrid, DownloadList, PressList } from "@/components/content/MediaCards";
import { PhotoGallery } from "@/components/content/PhotoGallery";
import { EmptyNote, PublicPage, SectionHeading } from "@/components/content/PublicPage";
import { VideoGrid } from "@/components/content/VideoGrid";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Media | Rajgir Marathon 2027",
  description: "Press releases, community highlights, official event photography, highlight videos and the press kit.",
};

const SECTIONS = [
  { href: "#press", title: "Press Releases", description: "Official announcements and statements.", Icon: LuNewspaper },
  { href: "#community", title: "Community (YT & IG)", description: "Creator reels, videos and runner photos.", Icon: LuSparkles },
  { href: "#photos", title: "Photos", description: "Official event photography.", Icon: LuCamera },
  { href: "#videos", title: "Videos", description: "Highlights and race-day films.", Icon: LuVideo },
  { href: "#press-kit", title: "Press Kit", description: "Logos, fact sheets and downloads.", Icon: LuDownload },
] as const;

/** Media hub: press releases, community highlights, photos, videos and press kit stacked on one page. */
export default async function MediaPage() {
  const res = await api.content.media();
  const data = res.success ? res.data : null;
  const photos = data?.photos ?? [];
  const community = data?.community ?? [];
  const pressKit = data?.pressKit ?? [];
  const nothing =
    !data ||
    (data.press.length === 0 &&
      community.length === 0 &&
      data.albums.length === 0 &&
      photos.length === 0 &&
      data.videos.length === 0 &&
      pressKit.length === 0);

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Media" }]} title="Media" description="Press announcements, community YouTube & Instagram spotlights, official photography, videos and press kit." wide>
      <nav aria-label="Media sections" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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

      {!res.success ? <EmptyNote>Media could not be loaded right now. Please try again in a moment.</EmptyNote> : nothing ? <EmptyNote>Photos, videos, community highlights and press releases will appear here soon.</EmptyNote> : null}

      {data && data.press.length > 0 ? (
        <section id="press" className="space-y-4 scroll-mt-24">
          <SectionHeading title="Press Releases" href="/media/press-releases" />
          <PressList items={data.press} />
        </section>
      ) : null}

      {community.length > 0 ? (
        <section id="community" className="space-y-4 scroll-mt-24">
          <SectionHeading title="Community Spotlights (YouTube & Instagram)" />
          <CommunityGrid items={community} />
        </section>
      ) : null}

      {photos.length > 0 || (data && data.albums.length > 0) ? (
        <section id="photos" className="space-y-4 scroll-mt-24">
          <SectionHeading title="Official Photos" href="/media/photos" />
          {photos.length > 0 ? <PhotoGallery photos={photos} label="Official event photos" /> : null}
          {data && data.albums.length > 0 ? <AlbumGrid albums={data.albums} basePath="/media/photos" /> : null}
        </section>
      ) : null}

      {data && data.videos.length > 0 ? (
        <section id="videos" className="space-y-4 scroll-mt-24">
          <SectionHeading title="Videos" href="/media/videos" />
          <VideoGrid videos={data.videos} />
        </section>
      ) : null}

      {pressKit.length > 0 ? (
        <section id="press-kit" className="space-y-4 scroll-mt-24">
          <SectionHeading title="Press Kit Downloads" href="/media/downloads" />
          <DownloadList items={pressKit} />
        </section>
      ) : null}
    </PublicPage>
  );
}
