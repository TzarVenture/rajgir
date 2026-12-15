import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PressKitAdminView } from "@/components/admin/content/PressKitAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Press kit | Admin | Rajgir Marathon" };

/** Logos, fact sheets and photos journalists can download from /media/downloads. */
export default async function PressKitAdminPage() {
  await requireUser("/admin/press-kit");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.adminContent.pressKit(ctx);
  return <PressKitAdminView files={res.data ?? []} error={res.success ? null : (res.error ?? "Could not load the press kit.")} />;
}
