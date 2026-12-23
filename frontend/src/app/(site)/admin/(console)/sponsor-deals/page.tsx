import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminSponsorDealsList } from "@/components/sponsorDeal/AdminSponsorDealsList";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sponsor Deals | Admin | Rajgir Marathon",
};

export default async function AdminSponsorDealsPage() {
  await requireUser("/admin/sponsor-deals");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.admin.sponsorDeals(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Sponsor Deals & Messages"
        subtitle="One page per sponsor: the conversation, versioned terms, payment requests and the deliverables checklist."
      />
      {res.success && res.data ? (
        <AdminSponsorDealsList rows={res.data} />
      ) : (
        <Notice tone="error" title="Sponsor deals could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
