import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { PartnerReviews } from "@/components/dashboard/tourism/PartnerReviews";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, getCurrentUser } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Guest Reviews | Rajgir Marathon 2027",
};

/** Ratings guests left after their stay or tour, with a public reply for each. */
export default async function TourismReviewsPage() {
  await requirePartnerDashboard("TOURISM_PARTNER");
  const [ctx, user] = await Promise.all([authContext(), getCurrentUser()]);
  if (!ctx || !user) redirect("/login");
  const res = await api.tourism.partnerReviews(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Visitor Stays &amp; Experiences</Badge>}
        title="Guest Reviews"
        subtitle="Guests can rate a stay or tour once it has taken place. Replies are public under the review, with a Host badge. Report anything abusive to the organisers."
      />
      {res.success && res.data ? (
        <PartnerReviews initial={res.data} hostUserId={user.id} />
      ) : (
        <Notice tone="error" title="Reviews could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
