import { ApplicationStatus } from "@/components/dashboard/influencer/ApplicationStatus";
import { InfluencerLoadProblem } from "@/components/dashboard/influencer/InfluencerLoadProblem";
import { InfluencerStatusBadge } from "@/components/dashboard/influencer/InfluencerStatusBadge";
import { MySocialAccounts } from "@/components/dashboard/influencer/MySocialAccounts";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { LinkButton } from "@/components/ui";
import { formatDateTime } from "@/lib/event";
import { getInfluencerDashboardContext } from "@/lib/influencerDashboard";

export const metadata = { title: "My influencer application | Rajgir Marathon 2027" };

export default async function InfluencerApplicationPage() {
  const { load, data } = await getInfluencerDashboardContext("/dashboard/influencer/application");
  if (!data) return <InfluencerLoadProblem load={load} />;
  const { inf, status, creatorId } = data;

  return (
    <div className="max-w-4xl space-y-6">
      <DashboardHeading
        eyebrow={<InfluencerStatusBadge status={status} />}
        title="My application"
        subtitle={`Reference ${creatorId}`}
        actions={
          <LinkButton href="/dashboard/influencer/profile" variant="secondary" size="md">
            Edit details
          </LinkButton>
        }
      />
      <ApplicationStatus status={status} reason={inf.statusReason} />
      <SectionCard title="What you sent">
        <DetailList
          rows={[
            { label: "Name", value: inf.fullName },
            { label: "Creator name", value: inf.stageName || "Not given" },
            { label: "Email", value: inf.email },
            { label: "Mobile", value: inf.phone || "Not given" },
            { label: "City", value: [inf.city, inf.country].filter(Boolean).join(", ") || "Not given" },
            { label: "Languages", value: inf.languages || "Not given" },
            { label: "Content topic", value: inf.targetNiche || "Not given" },
            { label: "Bio", value: inf.bio || "Not given" },
            { label: "What you offer", value: inf.collaborationDeliverables || "Not given" },
            { label: "Sent on", value: formatDateTime(inf.submittedAt) },
            ...(inf.reviewedAt && status !== "pending" ? [{ label: "Reviewed on", value: formatDateTime(inf.reviewedAt) }] : []),
          ]}
        />
      </SectionCard>
      <SectionCard title="Social accounts">
        <MySocialAccounts accounts={inf.socialAccounts} youtubeAuto={inf.youtubeAuto} readOnly />
      </SectionCard>
    </div>
  );
}
