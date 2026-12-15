import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AlbumAdminView } from "@/components/admin/content/AlbumAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Album | Admin | Rajgir Marathon" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One album: details, upload photos, captions, bib tags, cover, order, publish. */
export default async function AlbumAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/admin/media/${id}`);
  if (!UUID.test(id)) notFound();
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const [album, races] = await Promise.all([api.adminContent.album(id, ctx), api.adminContent.races(ctx)]);
  if (album.statusCode === 404) notFound();

  return (
    <AlbumAdminView
      album={album.data ?? null}
      error={album.success ? null : (album.error ?? "Could not load the album.")}
      races={(races.data ?? []).map((r) => ({ id: r.id, label: `${r.distance} · ${r.title}` }))}
    />
  );
}
