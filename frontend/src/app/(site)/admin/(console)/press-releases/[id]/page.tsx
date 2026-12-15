import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PressEditorView } from "@/components/admin/content/PressAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Press release | Admin | Rajgir Marathon" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PressReleaseAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/admin/press-releases/${id}`);
  if (!UUID.test(id)) notFound();
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.adminContent.press(id, ctx);
  if (res.statusCode === 404) notFound();
  return <PressEditorView release={res.data ?? null} error={res.success ? null : (res.error ?? "Could not load the press release.")} />;
}
