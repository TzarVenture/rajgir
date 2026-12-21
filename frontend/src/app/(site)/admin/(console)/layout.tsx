import type { ReactNode } from "react";
import { LuLogOut } from "react-icons/lu";
import { logout } from "@/app/actions/auth";
import { Button } from "@/components/ui";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { roleLabel } from "@/lib/auth/roles";
import { authContext, getCurrentUser } from "@/lib/auth/session";
import { api, type ApiAppealsSummary } from "@/lib/api";
import { ADMIN_NAV } from "@/lib/navigation";

/** Sidebar link -> the open-appeals count shown next to it. */
const APPEAL_BADGES: Record<string, keyof ApiAppealsSummary> = {
  "/admin/appeals": "total",
  "/admin/appeals/profiles": "profiles",
  "/admin/appeals/runner-limit": "runnerLimit",
  "/admin/appeals/community-limit": "communityLimit",
  "/admin/appeals/member-limit": "memberLimit",
  "/admin/appeals/late-entry": "lateEntry",
  "/admin/appeals/volunteer": "volunteer",
  "/admin/appeals/sponsor-offer": "sponsorOffers",
};

/** Open-appeal counts for the sidebar; the sidebar still renders (without counts) if they cannot be loaded. */
async function appealCounts(): Promise<ApiAppealsSummary | null> {
  const ctx = await authContext();
  if (!ctx) return null;
  const res = await api.admin.appealsSummary(ctx).catch(() => null);
  return res?.success && res.data ? res.data : null;
}

/**
 * Admin console shell (sidebar, top bar). The staff-only gate is in the parent admin/layout.tsx;
 * signed-out visitors get no shell, and the page itself redirects them to /login with its own URL.
 */
export default async function AdminConsoleLayout({ children }: Readonly<{ children: ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) return children;
  const counts = await appealCounts();
  const items = ADMIN_NAV.filter((item) => !item.hidden).map((item) => {
    const key = APPEAL_BADGES[item.href];
    const n = key && counts ? counts[key] : undefined;
    return typeof n === "number" && n > 0 ? { ...item, badge: n } : item;
  });
  return (
    <DashboardShell
      items={items}
      userName={user.name}
      userRole={user.role}
      roleLabel={roleLabel(user.role)}
      headerTitle=""
      footerText="Rajgir Marathon 2027 | Admin & Race Operations Console"
      logoHref="/admin/dashboard"
      publicSiteHref="/"
      logoutForm={
        <form action={logout}>
          <Button type="submit" variant="secondary" size="md" icon={LuLogOut}>
            Log out
          </Button>
        </form>
      }
    >
      {children}
    </DashboardShell>
  );
}
