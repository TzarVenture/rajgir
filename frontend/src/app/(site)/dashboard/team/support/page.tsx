import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "Team & Club Helpdesk | Rajgir Marathon 2027",
};

export default async function TeamSupportPage() {
  const data = await requireGroupDashboard("TEAM_CAPTAIN");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.team}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.teamName ?? "Running Club")}
    />
  );
}
