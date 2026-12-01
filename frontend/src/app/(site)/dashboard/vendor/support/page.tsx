import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "Expo Vendor Desk | Rajgir Marathon 2027",
};

export default async function VendorSupportPage() {
  const data = await requirePartnerDashboard("VENDOR");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.vendor}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.businessName ?? "Expo Vendor")}
    />
  );
}
