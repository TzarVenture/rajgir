import Link from "next/link";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { authContext } from "@/lib/auth/session";
import { api } from "@/lib/api";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { SponsorSubmissionsManager } from "@/components/dashboard/sponsor/SponsorSubmissionsManager";
import { Badge, buttonClasses } from "@/components/ui";

export const metadata = {
  title: "Offers, Giveaways & Deliverables | Rajgir Marathon 2027",
};

export default async function SponsorDeliverablesPage() {
  const [, ctx] = await Promise.all([requirePartnerDashboard("SPONSOR"), authContext()]);
  const subRes = ctx ? await api.partners.sponsorSubmissions(ctx) : null;
  const offers = subRes?.success && subRes.data ? subRes.data.offers : [];
  const giveaways = subRes?.success && subRes.data ? subRes.data.giveaways : [];

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Offers &amp; Giveaways</Badge>}
        title="Sponsor Offers &amp; Giveaways"
        subtitle="Submit sponsorship offers and runner giveaways for the organisers to approve, and follow each decision."
        actions={
          <Link href="/dashboard/sponsor/profile" className={buttonClasses({ variant: "secondary", size: "md" })}>
            Update Brand Profile
          </Link>
        }
      />

      <SectionCard
        title="Offers &amp; Giveaways"
        description="Create, edit or withdraw your offers and runner giveaways. You get a notification when the organisers decide. Approved items are locked; an approved giveaway can be paused or resumed."
      >
        <SponsorSubmissionsManager initialOffers={offers} initialGiveaways={giveaways} />
      </SectionCard>
    </div>
  );
}
