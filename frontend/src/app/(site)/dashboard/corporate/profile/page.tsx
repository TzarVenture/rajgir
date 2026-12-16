import { getCurrentUser } from "@/lib/auth/session";
import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { GroupProfileHub } from "@/components/dashboard/group/GroupProfileHub";
import { Badge } from "@/components/ui";

export const metadata = {
  title: "Company Profile & Settings | Rajgir Marathon 2027",
};

export default async function CorporateProfilePage() {
  const [data, user] = await Promise.all([
    requireGroupDashboard("CORPORATE_MANAGER"),
    getCurrentUser(),
  ]);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Settings &amp; Identity</Badge>}
        title="Company Profile &amp; Account Settings"
        subtitle="Manage your corporate details, GSTIN, manager contact, and account security."
      />
      <ProfilePhotoCard name={user?.name ?? "Account"} avatarUrl={user?.avatarUrl} />
      <GroupProfileHub initial={data} />
    </div>
  );
}
