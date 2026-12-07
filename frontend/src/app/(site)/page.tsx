import { redirect } from "next/navigation";
import { HomePage } from "@/components/home/HomePage";
import { homePath } from "@/lib/auth/paths";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaffRole, MEMBER_HOME } from "@/lib/navigation/memberNav";
import { loadRaceCategories } from "@/lib/raceCategories.server";

/**
 * Homepage. Only shown to guests; signed-in users are redirected to their member home (/races)
 * or onboarding/admin portal so registered users stay inside the member experience.
 */
export default async function RealMarathonHomePage() {
  const user = await getCurrentUser();
  if (user) {
    const isMember = user.emailVerified && !!user.role && user.status !== "PENDING_ONBOARDING" && !isStaffRole(user.role);
    redirect(isMember ? MEMBER_HOME : homePath(user));
  }

  const { ok, categories } = await loadRaceCategories();
  return <HomePage categories={categories} categoriesAvailable={ok} />;
}
