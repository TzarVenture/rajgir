import { getCurrentUser, authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { PartnerProfileHub } from "@/components/dashboard/partner/PartnerProfileHub";
import { TourismPartnerSettings } from "@/components/dashboard/tourism/TourismPartnerSettings";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";

export const metadata = {
  title: "Partner Profile & Settings | Rajgir Marathon 2027",
};

export default async function TourismProfilePage() {
  const [data, user, ctx] = await Promise.all([requirePartnerDashboard("TOURISM_PARTNER"), getCurrentUser(), authContext()]);
  const details = ctx ? await api.tourism.partnerDetails(ctx) : null;

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Settings &amp; Identity</Badge>}
        title="Partner Profile &amp; Account Settings"
        subtitle="Get verified, set your map location and amenities, and update your property details, runner discount, contact phone and password."
      />
      {details?.success && details.data ? (
        <TourismPartnerSettings initial={details.data} />
      ) : (
        <Notice tone="warning" title="Verification and location settings could not be loaded">
          {details?.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
      <ProfilePhotoCard name={user?.name ?? "Account"} avatarUrl={user?.avatarUrl} />
      <PartnerProfileHub initial={data} />
    </div>
  );
}
