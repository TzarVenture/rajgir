import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminSectionView } from "@/components/admin/AdminSectionView";
import { TourismAdminView, type TourismAdminTab } from "@/components/admin/TourismAdminView";
import { loadAdminSection } from "@/lib/admin/sectionData";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Tourism | Admin | Rajgir Marathon" };

/**
 * Tourism marketplace for staff: review partner packages before they go public, and oversee every booking
 * (cancel, record refunds). The staff-only check is in admin/layout.tsx and enforced again by the API.
 */
export default async function AdminTourismPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("/admin/tourism");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const { tab } = await searchParams;
  const [packages, bookings, verifications, reviews, section] = await Promise.all([
    api.tourism.adminPackages(ctx),
    api.tourism.adminBookings(ctx),
    api.tourism.adminPartners(ctx),
    api.tourism.adminReviews(ctx),
    loadAdminSection("tourism", ctx),
  ]);
  const tabs: TourismAdminTab[] = ["packages", "bookings", "verification", "reviews", "partners"];

  return (
    <TourismAdminView
      initialTab={tabs.includes(tab as TourismAdminTab) ? (tab as TourismAdminTab) : "packages"}
      packages={packages.success ? (packages.data ?? []) : null}
      bookings={bookings.success ? (bookings.data ?? []) : null}
      verifications={verifications.success ? (verifications.data ?? []) : null}
      reviews={reviews.success ? (reviews.data ?? []) : null}
      partners={
        <AdminSectionView
          slug="tourism"
          title="Partner applications"
          description="Hotels, transport and guides who applied as tourism partners. Approve a partner before their packages can go live."
          data={section.data}
          failed={section.failed}
          currentUserId={user.id}
        />
      }
      error={!packages.success ? (packages.error ?? "Could not load packages.") : !bookings.success ? (bookings.error ?? "Could not load bookings.") : null}
    />
  );
}
