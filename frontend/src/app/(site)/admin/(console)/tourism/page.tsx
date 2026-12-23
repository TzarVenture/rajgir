import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TourismAdminView } from "@/components/admin/TourismAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Tourism Packages | Admin | Rajgir Marathon" };

/** Where the old tabbed page's ?tab= links now live: each job has its own sidebar page. */
const MOVED: Record<string, string> = {
  bookings: "/admin/bookings",
  verification: "/admin/tourism/verification",
  reviews: "/admin/tourism/reviews",
  partners: "/admin/tourism/partners",
};

/**
 * Partner packages for staff: review them before they go public, correct, feature, hide or delete them.
 * The staff-only check is in admin/layout.tsx and enforced again by the API.
 */
export default async function AdminTourismPackagesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  if (tab && MOVED[tab]) redirect(MOVED[tab]);
  await requireUser("/admin/tourism");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const packages = await api.tourism.adminPackages(ctx);
  return (
    <TourismAdminView
      section="packages"
      packages={packages.success ? (packages.data ?? []) : null}
      error={packages.success ? null : (packages.error ?? "Could not load packages.")}
    />
  );
}
