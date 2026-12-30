import { ApplicationStatus } from "@/components/dashboard/influencer/ApplicationStatus";
import { MyReferralLinks, RequestReferralAccess } from "@/components/dashboard/influencer/MyReferrals";
import { InfluencerLoadProblem } from "@/components/dashboard/influencer/InfluencerLoadProblem";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { ReferralDays, ReferralTotals } from "@/components/influencer/ReferralLinks";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { getInfluencerDashboardContext } from "@/lib/influencerDashboard";
import { withShareData } from "@/lib/shareLinks";

export const metadata = { title: "Referral links | Rajgir Marathon 2027" };

export default async function InfluencerReferralsPage() {
  const { ctx, load, data } = await getInfluencerDashboardContext("/dashboard/influencer/referrals");
  if (!data || !ctx) return <InfluencerLoadProblem load={load} />;

  const res = await api.influencers.referrals(ctx);
  const referrals = res.data;
  const access = referrals?.access ?? data.inf.referralStatus;
  const on = data.approved && access === "enabled";

  return (
    <div className="space-y-6">
      <DashboardHeading title="Referral links" subtitle="Share your links and see how many people open them, sign up and register for a race." />
      {data.approved ? null : <ApplicationStatus status={data.status} reason={data.inf.statusReason} />}
      {res.success ? null : <Notice tone="error">{res.error ?? "We could not load your referral links."}</Notice>}

      {data.approved && access === "requested" ? (
        <Notice tone="info" title="Request sent">
          The organisers will contact you and then switch your links on.
        </Notice>
      ) : null}
      {data.approved && (access === "none" || access === "disabled") ? (
        <SectionCard title="Get referral links">
          <RequestReferralAccess again={access === "disabled"} />
        </SectionCard>
      ) : null}

      {referrals && (on || referrals.links.length > 0) ? (
        <>
          <ReferralTotals totals={referrals.totals} />
          <SectionCard title="Your links" description="A signup counts for the last link a person opened in the 30 days before.">
            <MyReferralLinks links={await withShareData(referrals.links)} maxLinks={referrals.maxLinks} canEdit={on} blocked={on ? undefined : "Clicks and signups count again once the organisers switch your referral links on."} />
          </SectionCard>
          <SectionCard title="By date" description="Last 30 days">
            <ReferralDays daily={referrals.daily} />
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
