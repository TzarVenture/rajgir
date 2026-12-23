import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TourismAdminView } from "@/components/admin/TourismAdminView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Guest Reviews | Admin | Rajgir Marathon" };

/** Staff moderate guest reviews of tourism partners. */
export default async function AdminTourismReviewsPage() {
  await requireUser("/admin/tourism/reviews");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const reviews = await api.tourism.adminReviews(ctx);
  return (
    <TourismAdminView
      section="reviews"
      reviews={reviews.success ? (reviews.data ?? []) : null}
      error={reviews.success ? null : (reviews.error ?? "Could not load reviews.")}
    />
  );
}
