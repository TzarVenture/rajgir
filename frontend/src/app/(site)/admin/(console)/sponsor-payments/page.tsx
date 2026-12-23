import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminSponsorPaymentsView } from "@/components/sponsorDeal/AdminSponsorPaymentsView";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sponsor Payments | Admin | Rajgir Marathon",
};

export default async function AdminSponsorPaymentsPage() {
  await requireUser("/admin/sponsor-payments");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.admin.sponsorPayments(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Sponsor Payments"
        subtitle="Every amount released to sponsors: what is paid, what is waiting or overdue, and payments that must be refunded. Request new payments from a sponsor's deal page."
      />
      {res.success && res.data ? (
        <AdminSponsorPaymentsView payments={res.data} />
      ) : (
        <Notice tone="error" title="Sponsor payments could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
