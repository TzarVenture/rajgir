import { requireGroupDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { GroupRosterManager } from "@/components/dashboard/group/GroupRosterManager";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { Badge } from "@/components/ui";

export const metadata = {
  title: "Student Roster & Bulk Upload | Rajgir Marathon 2027",
};

export default async function SchoolRosterPage() {
  const data = await requireGroupDashboard("SCHOOL_COORDINATOR");
  // Race categories (fees, age limits, places) come from the race_categories table.
  const { categories } = await loadRaceCategories();

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">School Contingent</Badge>}
        title="Student Runner Roster &amp; Bulk Upload"
        subtitle="Add students manually or upload an Excel / CSV sheet. Students do not need individual logins or emails."
      />
      <GroupRosterManager categories={categories} initial={data} memberLabel="Student" defaultRelation="Parent / Guardian" />
    </div>
  );
}
