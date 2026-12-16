import { getCurrentUser } from "@/lib/auth/session";
import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { GroupProfileHub } from "@/components/dashboard/group/GroupProfileHub";
import { Badge } from "@/components/ui";

export const metadata = {
  title: "Club Profile & Settings | Rajgir Marathon 2027",
};

export default async function TeamProfilePage() {
  const [data, user] = await Promise.all([
    requireGroupDashboard("TEAM_CAPTAIN"),
    getCurrentUser(),
  ]);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Settings &amp; Identity</Badge>}
        title="Club Profile &amp; Account Settings"
        subtitle="Update your running club information, captain contact details, and password."
      />
      <ProfilePhotoCard name={user?.name ?? "Account"} avatarUrl={user?.avatarUrl} />
      <GroupProfileHub initial={data} />
    </div>
  );
}
