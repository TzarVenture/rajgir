import { redirect } from "next/navigation";
import { homePath } from "@/lib/auth/paths";
import { requireUser } from "@/lib/auth/session";

/** Sends each signed-in user to the right place: verify, choose role, registration, or their portal. */
export default async function DashboardDispatcher() {
  const user = await requireUser("/dashboard");
  redirect(homePath(user));
}
