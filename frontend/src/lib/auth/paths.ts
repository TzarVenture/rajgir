import type { AppUser } from "@/lib/auth/session";
import { dashboardPathForRole, registerPathForRole } from "@/lib/auth/roles";
import { isStaffRole } from "@/lib/navigation/memberNav";

/**
 * Where a user lands after signing in, signing up or following the email-verification link when they did not
 * come from a specific page: their own portal (role dashboard, or the admin console for staff).
 * Accounts still waiting for approval also land in their dashboard, which shows an "under review" notice.
 */
export function homePath(user: Pick<AppUser, "role" | "status" | "emailVerified">): string {
  if (!user.emailVerified) return "/verify-email";
  if (!user.role) return "/register";
  // Role saved but the form was never submitted (older accounts): continue that registration.
  if (user.status === "PENDING_ONBOARDING") return registerPathForRole(user.role);
  if (isStaffRole(user.role)) return "/admin/dashboard";
  return dashboardPathForRole(user.role);
}

/**
 * Where to go once the final registration form is saved. With a session (email verification off, or already
 * verified) that is the portal; without one (verification required) the person must confirm their email first.
 */
export function postRegistrationPath(role: string | null | undefined, signedIn: boolean, email?: string): string {
  if (!signedIn) return email ? `/verify-email?email=${encodeURIComponent(email)}` : "/verify-email";
  return dashboardPathForRole(role);
}
