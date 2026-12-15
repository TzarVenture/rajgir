import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PhotoGallery } from "@/components/content/PhotoGallery";
import { EmptyNote, PublicPage } from "@/components/content/PublicPage";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/content/format";

/** One published album, for /media/photos/[slug] (event) and /results/photos/[slug] (race day). */
const load = async (slug: string) => (/^[a-z0-9-]{1,100}$/.test(slug) ? api.content.album(slug) : null);

export async function albumMetadata(slug: string): Promise<Metadata> {
  const res = await load(slug);
  const a = res?.success ? res.data : null;
  if (!a) return { title: "Photos | Rajgir Marathon 2027" };
  const cover = a.items[0]?.url;
  return {
    title: `${a.title} | Photos | Rajgir Marathon 2027`,
    description: a.description ?? `${a.items.length} photos from the Rajgir Marathon.`,
    openGraph: { title: a.title, images: cover ? [cover] : undefined },
  };
}

export async function AlbumPage({ slug, section }: { slug: string; section: "EVENT" | "RACE_DAY" }) {
  const res = await load(slug);
  if (!res || res.statusCode === 404) notFound();
  const album = res.success ? res.data : null;
  if (!album) throw new Error(res.error ?? "Could not load the album.");
  // An album lives on one page only; the other address is not a valid link.
  if (album.section !== section) notFound();

  const parent = section === "EVENT" ? { label: "Media", href: "/media", list: "Photos", listHref: "/media/photos" } : { label: "Results", href: "/results", list: "Race Photos", listHref: "/results/photos" };
  const meta = [album.eventDate ? formatDate(album.eventDate) : null, album.raceCategory?.distance, `${album.items.length} photos`].filter(Boolean).join(" · ");

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: parent.label, href: parent.href }, { label: parent.list, href: parent.listHref }, { label: album.title }]}
      title={album.title}
      description={
        <>
          <span className="block">{meta}</span>
          {album.description ? <span className="mt-1 block">{album.description}</span> : null}
        </>
      }
      wide
    >
      {album.items.length === 0 ? <EmptyNote>This album has no photos yet.</EmptyNote> : <PhotoGallery photos={album.items} label={`${album.title} photos`} />}
    </PublicPage>
  );
}
