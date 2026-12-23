import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { PartnerPayments } from "@/components/dashboard/tourism/PartnerPayments";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Payments & Revenue | Rajgir Marathon 2027",
};

/** Dedicated payment details, revenue analytics and refund tracking for tourism partners. */
export default async function TourismPaymentsPage() {
  await requirePartnerDashboard("TOURISM_PARTNER");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.tourism.partnerBookings(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Visitor Stays &amp; Experiences</Badge>}
        title="Payments & Revenue"
        subtitle="Track collected payments, net revenue, pending checkouts, refunds and payment trends across all your listings."
      />
      {res.success && res.data ? (
        <PartnerPayments bookings={res.data} />
      ) : (
        <Notice tone="error" title="Payments could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
