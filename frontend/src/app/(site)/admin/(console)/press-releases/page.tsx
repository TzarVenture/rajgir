import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PressListAdminView } from "@/components/admin/content/PressAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Press releases | Admin | Rajgir Marathon" };

/** Press releases for /media/press-releases: draft, schedule, publish. Staff-only; the API checks the role again. */
export default async function PressReleasesAdminPage() {
  await requireUser("/admin/press-releases");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.adminContent.pressList(ctx);
  return <PressListAdminView releases={res.data ?? []} error={res.success ? null : (res.error ?? "Could not load press releases.")} />;
}
