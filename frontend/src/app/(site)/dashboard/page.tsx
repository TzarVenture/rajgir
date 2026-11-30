import { redirect } from "next/navigation";
import { homePath } from "@/lib/auth/paths";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { MEMBER_HOME } from "@/lib/navigation/memberNav";
import { requireUser } from "@/lib/auth/session";

/** Sends each signed-in user to the right place: verify, choose role, registration, approval wait, or their dashboard. */
export default async function DashboardDispatcher() {
  const user = await requireUser("/dashboard");

  const next = homePath(user);
  // MEMBER_HOME is where active members land after login; /dashboard itself must still open their dashboard.
  if (next !== "/dashboard" && next !== MEMBER_HOME) redirect(next);

  redirect(dashboardPathForRole(user.role));
}
