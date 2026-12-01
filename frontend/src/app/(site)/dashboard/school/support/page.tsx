import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
import { PortalSupportView } from "@/components/dashboard/support/PortalSupportView";

export const metadata = {
  title: "School Helpdesk | Rajgir Marathon 2027",
};

export default async function SchoolSupportPage() {
  const data = await requireGroupDashboard("SCHOOL_COORDINATOR");
  return (
    <PortalSupportView
      config={PORTAL_SUPPORT_CONFIGS.school}
      contactName={data.identity.fullName}
      contactEmail={data.identity.email}
      contactPhone={data.identity.phone}
      organizationName={String(data.profile.schoolName ?? "School Contingent")}
    />
  );
}
