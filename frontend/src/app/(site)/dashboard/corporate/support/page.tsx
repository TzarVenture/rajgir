import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "Corporate Helpdesk | Rajgir Marathon 2027",
};

export default async function CorporateSupportPage() {
  const data = await requireGroupDashboard("CORPORATE_MANAGER");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.corporate}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.companyName ?? "Corporate Partner")}
    />
  );
}
