import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminSectionView } from "@/components/admin/AdminSectionView";
import { TourismAdminView } from "@/components/admin/TourismAdminView";
import { loadAdminSection } from "@/lib/admin/sectionData";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Partner Applications | Admin | Rajgir Marathon" };

/** Hotels, transport and guides who applied as tourism partners. A partner is approved before their packages go live. */
export default async function AdminTourismPartnersPage() {
  const user = await requireUser("/admin/tourism/partners");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const section = await loadAdminSection("tourism", ctx);
  return (
    <TourismAdminView
      section="partners"
      partners={
        <AdminSectionView
          slug="tourism"
          title="Partner applications"
          description="Approve a partner before their packages can go live."
          data={section.data}
          failed={section.failed}
          currentUserId={user.id}
        />
      }
    />
  );
}
