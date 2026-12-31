import { LuClipboardCheck, LuMousePointerClick, LuUserPlus, LuUsers } from "react-icons/lu";
import { ActionItems, type ActionItem } from "@/components/dashboard/ActionItems";
import { ApplicationStatus } from "@/components/dashboard/influencer/ApplicationStatus";
import { InfluencerLoadProblem } from "@/components/dashboard/influencer/InfluencerLoadProblem";
import { InfluencerStatusBadge } from "@/components/dashboard/influencer/InfluencerStatusBadge";
import { QuickActionsCard } from "@/components/dashboard/overview/OverviewWidgets";
import { Avatar } from "@/components/profile/Avatar";
import { Card, Notice, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { EVENT, formatDate } from "@/lib/event";
import { audienceWord, formatCount, platformLabel } from "@/lib/influencers";
import { getInfluencerDashboardContext } from "@/lib/influencerDashboard";

export const metadata = { title: "Influencer dashboard | Rajgir Marathon 2027" };

export default async function InfluencerDashboard() {
  const { user, ctx, load, data } = await getInfluencerDashboardContext("/dashboard/influencer");
  if (!data || !ctx) return <InfluencerLoadProblem load={load} />;

  const { inf, status, approved, main } = data;
  const [{ data: referrals }, payout] = await Promise.all([api.influencers.referrals(ctx), api.influencers.payoutDetails(ctx)]);
  const paymentsHref = "/dashboard/influencer/payments";
  const access = inf.referralStatus;
  const hasLinks = Boolean(referrals?.links.length);
  const place = [inf.city, inf.country].filter(Boolean).join(", ");

  const todo: ActionItem[] = [
    { id: "applied", title: "Application sent", detail: `Sent on ${formatDate(inf.submittedAt)}.`, state: "done" },
    {
      id: "review",
      title: "Review by the organisers",
      detail: approved ? "Approved." : status === "pending" ? "They open your profiles and decide." : status === "rejected" ? "Not approved. Update your profile and apply again." : "Your profile is not active.",
      state: approved ? "done" : status === "pending" ? "waiting" : "todo",
      action: status === "rejected" ? { label: "Edit profile", href: "/dashboard/influencer/profile" } : undefined,
    },
    {
      id: "referral",
      title: "Get referral access",
      detail: access === "enabled" ? "Your links are switched on." : access === "requested" ? "Request sent. The organisers will contact you." : "Ask the organisers to switch your links on.",
      state: !approved ? "later" : access === "enabled" ? "done" : access === "requested" ? "waiting" : "todo",
      action: approved && access !== "enabled" && access !== "requested" ? { label: "Request access", href: "/dashboard/influencer/referrals" } : undefined,
    },
    {
      id: "link",
      title: "Create and share your first link",
      detail: hasLinks ? "Done. Your results are on the referral page." : "Make one link for each place you share it.",
      state: hasLinks ? "done" : approved && access === "enabled" ? "todo" : "later",
      action: approved && access === "enabled" ? { label: "Create link", href: "/dashboard/influencer/referrals" } : undefined,
    },
    // Left out when the details could not be loaded: never ask for something already given.
    ...(payout.data && status !== "removed"
      ? [
          {
            id: "payout",
            title: "Add your payment details",
            detail: payout.data.details ? "Saved. Keep them up to date." : "Your UPI ID or bank account, and PAN, so the organisers can pay you.",
            state: payout.data.details ? "done" : approved ? "todo" : "later",
            action: approved && !payout.data.details ? { label: "Add details", href: paymentsHref } : undefined,
          } satisfies ActionItem,
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-start gap-4">
          <Avatar name={user.name} src={user.avatarUrl} size="lg" tone="brand" />
          <div className="min-w-0 space-y-1">
            <InfluencerStatusBadge status={status} />
            <h1 className="font-barlow text-2xl font-bold leading-tight text-charcoal-900 sm:text-3xl">{inf.fullName}</h1>
            <p className="text-sm text-charcoal-600">{[inf.stageName, inf.targetNiche, place].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      </Card>

      {approved ? (
        <Notice tone="info">
          Our team will contact you by phone or email about your collaboration. Questions? Write to{" "}
          <a href={`mailto:${EVENT.contacts.helpEmail}`} className="font-semibold underline">
            {EVENT.contacts.helpEmail}
          </a>
          .
        </Notice>
      ) : (
        <ApplicationStatus status={status} reason={inf.statusReason} />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={main ? `${platformLabel(main.platform)} ${audienceWord(main.platform)}` : "Followers"}
          value={formatCount(main?.followers)}
          icon={LuUsers}
          hint="Your main account"
        />
        <StatCard label="Link clicks" value={formatCount(referrals?.totals.clicks ?? 0)} icon={LuMousePointerClick} />
        <StatCard label="Signups" value={formatCount(referrals?.totals.signups ?? 0)} icon={LuUserPlus} />
        <StatCard label="Paid registrations" value={formatCount(referrals?.totals.paid ?? 0)} icon={LuClipboardCheck} />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Referral links", description: "Create, share, see results", href: "/dashboard/influencer/referrals" },
          { label: "Payout & payments", description: "Payment details and history", href: paymentsHref },
          { label: "Social accounts", description: "Add or update your profiles", href: "/dashboard/influencer/profile" },
          { label: approved ? "Post in the feed" : "See the feed", description: "Reach marathon members", href: "/feed" },
          { label: "Help", description: "Ask the organisers", href: "/dashboard/influencer/support" },
        ]}
      />

      <ActionItems title="Your next steps" items={todo} />
    </div>
  );
}
