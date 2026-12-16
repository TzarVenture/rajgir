import { getCurrentUser } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { PartnerProfileHub } from "@/components/dashboard/partner/PartnerProfileHub";
import { Badge } from "@/components/ui";

export const metadata = {
  title: "Brand Profile & Settings | Rajgir Marathon 2027",
};

export default async function SponsorProfilePage() {
  const [data, user] = await Promise.all([
    requirePartnerDashboard("SPONSOR"),
    getCurrentUser(),
  ]);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Settings &amp; Identity</Badge>}
        title="Brand Profile &amp; Account Settings"
        subtitle="Update your brand details, website, deliverables, contact phone, and password."
      />
      <ProfilePhotoCard name={user?.name ?? "Account"} avatarUrl={user?.avatarUrl} />
      <PartnerProfileHub initial={data} />
    </div>
  );
}
