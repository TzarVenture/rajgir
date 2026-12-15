import type { Metadata } from "next";
import { AlbumPage, albumMetadata } from "@/components/content/AlbumPage";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return albumMetadata((await params).slug);
}

export default async function RaceAlbumPage({ params }: Params) {
  return <AlbumPage slug={(await params).slug} section="RACE_DAY" />;
}
