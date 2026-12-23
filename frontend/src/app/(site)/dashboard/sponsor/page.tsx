import { LuAward, LuBriefcase, LuGift, LuGlobe, LuMegaphone, LuTicket } from "react-icons/lu";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { authContext } from "@/lib/auth/session";
import { api } from "@/lib/api";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import {
  ActivityTimeline,
  MiniDonutChart,
  QuickActionsCard,
} from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, StatCard } from "@/components/ui";

export const metadata = {
  title: "Official Sponsor Dashboard | Rajgir Marathon 2027",
};

export default async function SponsorOverviewPage() {
  const [data, ctx] = await Promise.all([requirePartnerDashboard("SPONSOR"), authContext()]);
  const p = data.profile;
  const subRes = ctx ? await api.partners.sponsorSubmissions(ctx) : null;
  const offers = subRes?.success && subRes.data ? subRes.data.offers : [];
  const giveaways = subRes?.success && subRes.data ? subRes.data.giveaways : [];

  const allSubs = [...offers, ...giveaways];
  const approvedCount = allSubs.filter((x) => x.status === "APPROVED").length;
  const pendingCount = allSubs.filter((x) => x.status === "PENDING").length;
  const discussionCount = allSubs.filter((x) => x.status === "IN_DISCUSSION").length;
  const rejectedCount = allSubs.filter((x) => x.status === "REJECTED").length;

  const recentItems = [
    ...offers.map((o) => ({
      id: `o-${o.id}`,
      title: `Offer: ${o.title}`,
      meta: o.adminNote ? `Admin note: ${o.adminNote}` : o.offerCategory,
      badge: o.status,
    })),
    ...giveaways.map((g) => ({
      id: `g-${g.id}`,
      title: `Giveaway: ${g.title}`,
      meta: g.adminNote ? `Admin note: ${g.adminNote}` : g.distributionChannel,
      badge: g.status,
    })),
  ].slice(0, 6);

  const statusLabel =
    p.status === "approved"
      ? "Approved"
      : p.status === "rejected"
        ? "Rejected"
        : p.status === "pending"
          ? "Pending review"
          : String(p.status ?? "Active");

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">Official Marathon Sponsor</Badge>
            <Badge tone={p.status === "rejected" ? "error" : p.status === "pending" ? "warning" : "success"}>
              {statusLabel}
            </Badge>
          </>
        }
        title={String(p.brandName ?? "Sponsor Partner")}
        subtitle={`Brand Lead: ${data.identity.fullName} • ${data.identity.email}`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Tier of Interest" value={String(p.tierInterest ?? "—")} hint="Final tier is agreed with the organisers" icon={LuAward} />
        <StatCard label="Budget Band" value={String(p.budgetBand ?? "—")} hint="Range chosen when you applied" icon={LuTicket} />
        <StatCard label="Industry" value={String(p.industry ?? "—")} hint="Brand category" icon={LuBriefcase} />
        <StatCard label="Offers Submitted" value={String(offers.length)} hint={`${offers.filter((o) => o.status === "APPROVED").length} approved`} icon={LuMegaphone} />
        <StatCard label="Giveaways" value={String(giveaways.length)} hint={`${giveaways.filter((g) => g.status === "APPROVED").length} approved`} icon={LuGift} />
        <StatCard label="Website" value={String(p.brandWebsite || "Not set")} hint="Public sponsor link" icon={LuGlobe} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MiniDonutChart
          title="Submissions Review Status"
          centerLabel="Total"
          emptyText="No offers or giveaways submitted yet."
          data={[
            { label: "Approved", value: approvedCount, color: "#137a45" },
            { label: "Pending review", value: pendingCount, color: "#c78a12" },
            { label: "In discussion", value: discussionCount, color: "#1f4fb5" },
            { label: "Rejected", value: rejectedCount, color: "#b3261e" },
          ]}
        />
        <ActivityTimeline
          title="Latest Offers & Giveaways"
          items={recentItems}
          emptyText="Submit your first offer or giveaway from Offers & Giveaways."
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Deal & Messages", description: "Talk to the organisers and answer their terms", href: "/dashboard/sponsor/deal" },
          { label: "Sponsorship Payments", description: "Pay amounts the organisers released and keep receipts", href: "/dashboard/sponsor/payments" },
          { label: "Deliverables Checklist", description: "Track what was promised and what you still send", href: "/dashboard/sponsor/checklist" },
          { label: "Offers & Giveaways", description: "Submit or track items for organiser approval", href: "/dashboard/sponsor/deliverables" },
          { label: "Brand Profile", description: "Update brand details, website & photo", href: "/dashboard/sponsor/profile" },
          { label: "Notifications", description: "Check approval alerts & updates", href: "/dashboard/notifications" },
          { label: "Sponsor Support", description: "Reach the partnerships desk", href: "/dashboard/sponsor/support" },
        ]}
      />

      <SectionCard title="Sponsorship Summary">
        <DetailList
          rows={[
            { label: "Brand Name", value: String(p.brandName ?? "—") },
            { label: "Tier of Interest", value: String(p.tierInterest ?? "—") },
            { label: p.status === "approved" ? "Approved Proposal" : "Your Proposal", value: String(p.proposalDeliverables || "Not added yet") },
          ]}
        />
      </SectionCard>
    </div>
  );
}
