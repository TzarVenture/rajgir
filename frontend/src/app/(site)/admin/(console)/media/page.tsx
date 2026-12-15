import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MediaAdminView } from "@/components/admin/content/MediaAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Photos & videos | Admin | Rajgir Marathon" };

/**
 * Photo albums and videos for /media (event) and /results (race day). Staff-only (admin/layout.tsx); the API checks
 * the role again.
 */
export default async function MediaAdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireUser("/admin/media");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const tab = (await searchParams).tab === "videos" ? "videos" : "albums";
  const [albums, videos, races] = await Promise.all([
    tab === "albums" ? api.adminContent.albums(ctx) : null,
    tab === "videos" ? api.adminContent.videos(ctx) : null,
    tab === "albums" ? api.adminContent.races(ctx) : null,
  ]);
  const failed = [albums, videos, races].find((r) => r && !r.success);

  return (
    <MediaAdminView
      tab={tab}
      albums={albums?.data ?? []}
      videos={videos?.data ?? []}
      races={(races?.data ?? []).map((r) => ({ id: r.id, label: `${r.distance} · ${r.title}` }))}
      error={failed ? (failed.error ?? "Could not load everything.") : null}
    />
  );
}
