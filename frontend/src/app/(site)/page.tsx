import { redirect } from "next/navigation";
import { HomePage } from "@/components/home/HomePage";
import { api } from "@/lib/api";
import { homePath } from "@/lib/auth/paths";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaffRole, MEMBER_HOME } from "@/lib/navigation/memberNav";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { loadRaceRoutes } from "@/lib/raceRoutes.server";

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

  const [{ ok, categories }, pkgRes, routes] = await Promise.all([
    loadRaceCategories(),
    api.tourism.packages().catch(() => null),
    loadRaceRoutes(),
  ]);
  const allPackages = pkgRes?.success && Array.isArray(pkgRes.data) ? pkgRes.data : [];
  const featured = allPackages.filter((p) => p.featured);
  const tourismPackages = (featured.length > 0 ? featured : allPackages).slice(0, 6);

  return <HomePage categories={categories} categoriesAvailable={ok} tourismPackages={tourismPackages} routes={routes} />;
}
