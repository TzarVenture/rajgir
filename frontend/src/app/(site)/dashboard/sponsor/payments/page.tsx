import { redirect } from "next/navigation";
import { LuBanknote, LuCircleAlert, LuWallet } from "react-icons/lu";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { inr } from "@/components/sponsorDeal/labels";
import { PaymentRequests } from "@/components/sponsorDeal/PaymentRequests";
import { Badge, Notice, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Sponsorship Payments | Rajgir Marathon 2027",
};

/** Amounts the organisers released for this sponsor to pay, paid online; receipts stay here. */
export default async function SponsorPaymentsPage() {
  await requirePartnerDashboard("SPONSOR");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.partners.sponsorPayments(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">My sponsorship</Badge>}
        title="Sponsorship Payments"
        subtitle="The organisers release each amount to pay here. Pay online by UPI, card or netbanking; your receipt details stay on this page."
      />
      {res.success && res.data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Agreed amount" value={inr(res.data.summary.agreedInr)} icon={LuWallet} />
            <StatCard label="Paid" value={inr(res.data.summary.paidInr)} icon={LuBanknote} />
            <StatCard label="To pay" value={inr(res.data.summary.requestedInr)} hint={res.data.summary.overdueCount ? `${res.data.summary.overdueCount} overdue` : undefined} icon={LuCircleAlert} />
          </div>
          <SectionCard title="Payment requests" description="Questions about a payment? Message the organisers from Deal & Messages.">
            <PaymentRequests payments={res.data.payments} viewer="sponsor" />
          </SectionCard>
        </>
      ) : (
        <Notice tone="error" title="Payments could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
