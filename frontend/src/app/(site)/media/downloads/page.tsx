import type { Metadata } from "next";
import Link from "next/link";
import { DownloadList } from "@/components/content/MediaCards";
import { EmptyNote, PublicPage } from "@/components/content/PublicPage";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Press Kit | Media | Rajgir Marathon 2027",
  description: "Official logos, fact sheets and photos of the Rajgir Marathon for the press.",
};

export default async function PressKitPage() {
  const res = await api.content.pressKit();
  const items = res.success ? (res.data?.items ?? []) : null;

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Media", href: "/media" }, { label: "Press Kit" }]}
      title="Press Kit"
      description={
        <>
          Official logos, fact sheets and photos for editorial use. For interviews and accreditation, contact the organisers through the <Link className="font-semibold text-brand-red hover:underline" href="/contact">contact page</Link>.
        </>
      }
    >
      {items === null ? (
        <EmptyNote>The press kit could not be loaded right now. Please try again in a moment.</EmptyNote>
      ) : items.length === 0 ? (
        <EmptyNote>The press kit will be available here soon.</EmptyNote>
      ) : (
        <DownloadList items={items} />
      )}
    </PublicPage>
  );
}
