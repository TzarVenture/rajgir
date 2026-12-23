import { redirect } from "next/navigation";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { Checklist } from "@/components/sponsorDeal/Checklist";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Deliverables Checklist | Rajgir Marathon 2027",
};

/** What was promised in the accepted terms, item by item, and what the sponsor still has to send. */
export default async function SponsorChecklistPage() {
  await requirePartnerDashboard("SPONSOR");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.partners.sponsorChecklist(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">My sponsorship</Badge>}
        title="Deliverables Checklist"
        subtitle="Everything included in your accepted terms, with who delivers it and when. Update the items you are responsible for and add a link to the file."
      />
      {res.success && res.data ? (
        <SectionCard title="Checklist">
          <Checklist items={res.data} viewer="sponsor" />
        </SectionCard>
      ) : (
        <Notice tone="error" title="The checklist could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
