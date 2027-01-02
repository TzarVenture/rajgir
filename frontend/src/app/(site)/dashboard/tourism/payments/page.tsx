import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { UnifiedTourismPayments } from "@/components/dashboard/tourism/UnifiedTourismPayments";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Payments | Rajgir Marathon 2027",
};

/** Single unified payments ledger for tourism partners: Credit (received from guests) and Debit (paid personally). */
export default async function TourismPaymentsPage() {
  await requirePartnerDashboard("TOURISM_PARTNER");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const [receivedRes, paidRes] = await Promise.all([
    api.tourism.partnerBookings(ctx),
    api.tourism.myBookings(ctx),
  ]);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Visitor Stays &amp; Experiences</Badge>}
        title="Payments"
        subtitle="Track all incoming payments from guests (credit) and your own outgoing payments (debit) in one place."
      />
      {receivedRes.success && receivedRes.data ? (
        <UnifiedTourismPayments
          receivedBookings={receivedRes.data}
          paidBookings={paidRes.success && paidRes.data ? paidRes.data : []}
        />
      ) : (
        <Notice tone="error" title="Payments could not be loaded">
          {receivedRes.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
