import type { Metadata } from "next";
import { LuCreditCard } from "react-icons/lu";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AllPortalPayments } from "@/components/payments/AllPortalPayments";
import { EmptyState, LinkButton, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Payments | Rajgir Marathon 2027",
  description: "All pending payments, completed payments, refunds, and cancelled transactions.",
};

const GROUP_ROLES = new Set(["TEAM_CAPTAIN", "SCHOOL_COORDINATOR", "CORPORATE_MANAGER"]);

/** Unified payment ledger for the signed-in user: tourism bookings, group race bulk payments, expo stalls, and sponsorships. */
export default async function DashboardPaymentsPage() {
  const user = await requireUser("/dashboard/payments");
  const ctx = await authContext();
  const isGroup = Boolean(user.role && GROUP_ROLES.has(user.role));

  const [tourismRes, vendorRes, sponsorRes, groupRes] = await Promise.all([
    ctx ? api.tourism.myBookings(ctx) : Promise.resolve(null),
    ctx && user.role === "VENDOR" ? api.partners.vendorOrders(ctx) : Promise.resolve(null),
    ctx && user.role === "SPONSOR" ? api.partners.sponsorPayments(ctx) : Promise.resolve(null),
    ctx && isGroup ? api.payments.listGroupOrders(ctx) : Promise.resolve(null),
  ]);

  const tourismBookings = tourismRes?.success && tourismRes.data ? tourismRes.data : [];
  const vendorOrders = vendorRes?.success && vendorRes.data ? vendorRes.data : [];
  const sponsorPayments = sponsorRes?.success && sponsorRes.data ? sponsorRes.data : null;
  const groupOrders = groupRes?.success && groupRes.data ? groupRes.data : [];
  const hasAny =
    tourismBookings.length > 0 ||
    vendorOrders.length > 0 ||
    (sponsorPayments?.payments?.length ?? 0) > 0 ||
    groupOrders.length > 0;

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Payments"
        subtitle="All your payments in one place — tourism bookings, group race entries, expo stalls, and sponsorships, with status and type filters."
      />

      {!tourismRes?.success && !hasAny ? (
        <Notice tone="warning" title="Your payments could not be loaded">
          {tourismRes?.error ?? "Please refresh the page in a moment."}
        </Notice>
      ) : !hasAny ? (
        <EmptyState
          icon={LuCreditCard}
          title="No payments yet"
          description="Any pending or completed payments for race entries, bookings, stalls, or sponsorships will appear here."
          action={<LinkButton href="/tourism">Browse Tourism</LinkButton>}
        />
      ) : (
        <AllPortalPayments
          tourismBookings={tourismBookings}
          vendorOrders={vendorOrders}
          sponsorPayments={sponsorPayments}
          groupOrders={groupOrders}
          groupHref={
            user.role === "TEAM_CAPTAIN"
              ? "/dashboard/team/races"
              : user.role === "SCHOOL_COORDINATOR"
                ? "/dashboard/school/races"
                : "/dashboard/corporate/races"
          }
        />
      )}
    </div>
  );
}
