import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { PartnerBookings } from "@/components/dashboard/tourism/PartnerBookings";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Booking Requests | Rajgir Marathon 2027",
};

/** Requests from guests: accept or decline, then record arrival. */
export default async function TourismBookingsPage() {
  await requirePartnerDashboard("TOURISM_PARTNER");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.tourism.partnerBookings(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Visitor Stays &amp; Experiences</Badge>}
        title="Booking Requests"
        subtitle="Accept or decline each request within 48 hours. Accepted guests then have 24 hours to pay; only paid bookings are confirmed."
      />
      {res.success && res.data ? (
        <PartnerBookings bookings={res.data} />
      ) : (
        <Notice tone="error" title="Bookings could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
