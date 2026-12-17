import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { PackageManager } from "@/components/dashboard/tourism/PackageManager";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export const metadata = {
  title: "Packages & Listings | Rajgir Marathon 2027",
};

/** The tourism partner's packages: create, edit, add a photo, submit for review, withdraw. */
export default async function TourismPackagesPage() {
  await requirePartnerDashboard("TOURISM_PARTNER");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.tourism.partnerPackages(ctx);

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Visitor Stays &amp; Experiences</Badge>}
        title="Packages & Listings"
        subtitle="Publish rooms, race-weekend packages, transfers and tours. The organisers review each package before it appears on the Tourism page."
      />
      {res.success && res.data ? (
        <PackageManager partnerStatus={res.data.partnerStatus} packages={res.data.packages} />
      ) : (
        <Notice tone="error" title="Your packages could not be loaded">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
