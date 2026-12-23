import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TourismAdminView } from "@/components/admin/TourismAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Partner Verification | Admin | Rajgir Marathon" };

/** Staff check the documents tourism partners upload before they get the verified badge. */
export default async function AdminTourismVerificationPage() {
  await requireUser("/admin/tourism/verification");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const partners = await api.tourism.adminPartners(ctx);
  return (
    <TourismAdminView
      section="verification"
      verifications={partners.success ? (partners.data ?? []) : null}
      error={partners.success ? null : (partners.error ?? "Could not load partners.")}
    />
  );
}
