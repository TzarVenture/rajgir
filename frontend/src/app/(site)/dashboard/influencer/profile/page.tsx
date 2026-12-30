import { ApplicationStatus } from "@/components/dashboard/influencer/ApplicationStatus";
import { InfluencerAccountSettings } from "@/components/dashboard/influencer/InfluencerAccountSettings";
import { InfluencerLoadProblem } from "@/components/dashboard/influencer/InfluencerLoadProblem";
import { InfluencerStatusBadge } from "@/components/dashboard/influencer/InfluencerStatusBadge";
import { MySocialAccounts } from "@/components/dashboard/influencer/MySocialAccounts";
import { ProfileEditor } from "@/components/dashboard/influencer/ProfileEditor";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { profileInput } from "@/lib/influencers";
import { getInfluencerDashboardContext } from "@/lib/influencerDashboard";

export const metadata = { title: "Influencer profile and account | Rajgir Marathon 2027" };

export default async function InfluencerProfilePage() {
  const { user, load, data } = await getInfluencerDashboardContext("/dashboard/influencer/profile");
  if (!data) return <InfluencerLoadProblem load={load} />;
  const { inf, status } = data;
  // The API refuses changes to suspended and removed profiles.
  const locked = status === "suspended" || status === "removed";

  return (
    <div className="max-w-4xl space-y-6">
      <DashboardHeading eyebrow={<InfluencerStatusBadge status={status} />} title="Profile and account" subtitle={`${inf.fullName}, ${inf.email}`} />
      {status === "rejected" || locked ? <ApplicationStatus status={status} reason={inf.statusReason} /> : null}
      <ProfilePhotoCard name={user.name} avatarUrl={user.avatarUrl} />
      <SectionCard title="Social accounts" description="The organisers open these profiles when they review you.">
        <MySocialAccounts accounts={inf.socialAccounts} youtubeAuto={inf.youtubeAuto} readOnly={locked} />
      </SectionCard>
      {locked ? null : (
        <SectionCard title="About you">
          <ProfileEditor initial={profileInput(inf)} />
        </SectionCard>
      )}
      <InfluencerAccountSettings />
    </div>
  );
}
