import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { GroupRacePayments } from "@/components/dashboard/group/GroupRacePayments";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { loadRaceCategories } from "@/lib/raceCategories.server";

export const metadata = {
  title: "Races & Payments | Team Portal",
};

export default async function TeamRacesPage() {
  const user = await requireUser("/dashboard/team/races");
  if (user.role !== "TEAM_CAPTAIN") redirect("/dashboard");
  const ctx = await authContext();
  const [res, races] = await Promise.all([ctx ? api.groups.dashboard(ctx) : Promise.resolve(null), loadRaceCategories()]);
  const runners = res?.success && res.data ? res.data.runners : [];

  return (
    <div className="space-y-6">
      <DashboardHeading
        title="Races & Bulk Payments"
        subtitle="Select runners from your squad roster, choose a race category, and pay in one transaction to register entries and issue bib numbers."
      />
      <GroupRacePayments runners={runners} categories={races.categories} orgLabel="Team" />
    </div>
  );
}
