import type { Metadata } from "next";
import { LuCreditCard } from "react-icons/lu";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { PortalMyPayments } from "@/components/tourism/PortalMyPayments";
import { EmptyState, LinkButton, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "My Payments | Rajgir Marathon 2027",
  description: "Pending payments, completed payments, refunds and cancelled tourism bookings.",
};

/** Pure payment ledger for any signed-in user's tourism bookings. */
export default async function DashboardPaymentsPage() {
  await requireUser("/dashboard/payments");
  const ctx = await authContext();
  const res = ctx ? await api.tourism.myBookings(ctx) : null;
  const bookings = res?.success && res.data ? res.data : [];

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Payments"
        subtitle="All tourism payments that need to be paid, completed payments, refunds, and cancelled unpaid bookings."
      />

      {!res?.success ? (
        <Notice tone="warning" title="Your payments could not be loaded">
          {res?.error ?? "Please refresh the page in a moment."}
        </Notice>
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={LuCreditCard}
          title="No payments yet"
          description="Once a tourism partner accepts your booking request, it appears here ready to pay."
          action={<LinkButton href="/tourism">Browse Tourism</LinkButton>}
        />
      ) : (
        <PortalMyPayments bookings={bookings} />
      )}
    </div>
  );
}
