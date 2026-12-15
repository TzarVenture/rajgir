import Link from "next/link";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { authContext } from "@/lib/auth/session";
import { api } from "@/lib/api";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { SponsorSubmissionsManager } from "@/components/dashboard/sponsor/SponsorSubmissionsManager";
import { Badge, buttonClasses } from "@/components/ui";

export const metadata = {
  title: "Offers, Giveaways & Deliverables | Rajgir Marathon 2027",
};

export default async function SponsorDeliverablesPage() {
  const [data, ctx] = await Promise.all([requirePartnerDashboard("SPONSOR"), authContext()]);
  const p = data.profile;
  const subRes = ctx ? await api.partners.sponsorSubmissions(ctx) : null;
  const offers = subRes?.success && subRes.data ? subRes.data.offers : [];
  const giveaways = subRes?.success && subRes.data ? subRes.data.giveaways : [];

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Offers, Giveaways &amp; Deliverables</Badge>}
        title="Sponsor Offers, Giveaways &amp; Deliverables"
        subtitle="Submit sponsorship offers/appeals and runner giveaways for Admin approval, and track your contracted deliverables."
        actions={
          <Link href="/dashboard/sponsor/profile" className={buttonClasses({ variant: "secondary", size: "md" })}>
            Update Brand Profile
          </Link>
        }
      />

      <SectionCard title="Partnership Entitlements">
        <DetailList
          rows={[
            { label: "Partner Brand", value: String(p.brandName ?? "—") },
            { label: "Tier", value: String(p.tierInterest ?? "—") },
            { label: "Agreed Deliverables", value: String(p.proposalDeliverables || "Stage backdrop, Bib logo, VIP Enclosure passes") },
            { label: "Approval Status", value: String(p.status ?? "pending").toUpperCase() },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Offers &amp; Giveaways (Admin Approval Queue)"
        description="Create, edit, or remove your sponsorship offers and runner giveaways. Approved items are locked from editing."
      >
        <SponsorSubmissionsManager initialOffers={offers} initialGiveaways={giveaways} />
      </SectionCard>
    </div>
  );
}
