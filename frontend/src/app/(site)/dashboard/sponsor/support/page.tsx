import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "Sponsorship Desk | Rajgir Marathon 2027",
};

export default async function SponsorSupportPage() {
  const data = await requirePartnerDashboard("SPONSOR");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.sponsor}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.brandName ?? data.profile.companyName ?? "Sponsor")}
    />
  );
}
