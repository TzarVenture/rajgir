import { redirect } from "next/navigation";
import { LuBanknote, LuHandshake, LuWallet } from "react-icons/lu";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { DealMessages } from "@/components/sponsorDeal/DealMessages";
import { STAGE, inr } from "@/components/sponsorDeal/labels";
import { TermsHistory } from "@/components/sponsorDeal/TermsHistory";
import { Badge, Notice, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Sponsorship Deal & Messages | Rajgir Marathon 2027",
};

/** The sponsor's deal: talk to the organisers, review terms and accept them or ask for changes. Everything is kept on record. */
export default async function SponsorDealPage() {
  await requirePartnerDashboard("SPONSOR");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.partners.sponsorDeal(ctx);

  if (!res.success || !res.data) {
    return (
      <Notice tone="error" title="Your sponsorship could not be loaded">
        {res.error ?? "Please refresh the page in a moment."}
      </Notice>
    );
  }
  const deal = res.data;
  const stage = STAGE[deal.stage];
  const openTerms = deal.terms.find((t) => t.status === "SENT");

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">My sponsorship</Badge>
            <Badge tone={stage.tone}>{stage.label}</Badge>
          </>
        }
        title="Deal & Messages"
        subtitle="Talk to the organisers, review the terms they send, and accept them or ask for changes. Every message and decision is kept here."
      />
      {stage.sponsorHint ? (
        <Notice tone={openTerms ? "warning" : "info"} title={openTerms ? `Terms version ${openTerms.version} need your answer` : stage.label}>
          {stage.sponsorHint}
        </Notice>
      ) : null}
      {deal.sponsor.decisionNote ? (
        <Notice tone="info" title="Note from the organisers">
          {deal.sponsor.decisionNote}
        </Notice>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Agreed amount" value={inr(deal.summary.agreedInr)} hint={deal.acceptedVersion ? `Terms version ${deal.acceptedVersion}` : "Not agreed yet"} icon={LuHandshake} />
        <StatCard label="Paid" value={inr(deal.summary.paidInr)} icon={LuWallet} />
        <StatCard label="To pay" value={inr(deal.summary.requestedInr)} hint={deal.summary.overdueCount ? `${deal.summary.overdueCount} overdue` : "See Payments"} icon={LuBanknote} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Messages" description={deal.unread ? `${deal.unread} new from the organisers.` : "Your conversation with the organisers."}>
          <DealMessages messages={deal.messages} viewer="sponsor" />
        </SectionCard>
        <SectionCard title="Terms" description="Each change is a new version. Accepting records your name and the time.">
          <TermsHistory terms={deal.terms} viewer="sponsor" />
        </SectionCard>
      </div>
    </div>
  );
}
