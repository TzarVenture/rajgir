import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "Hospitality Desk | Rajgir Marathon 2027",
};

export default async function TourismSupportPage() {
  const data = await requirePartnerDashboard("TOURISM_PARTNER");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.tourism}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.propertyName ?? data.profile.businessName ?? "Tourism Partner")}
    />
  );
}
