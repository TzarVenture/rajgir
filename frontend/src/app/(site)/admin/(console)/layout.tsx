import type { ReactNode } from "react";
import { LuLogOut } from "react-icons/lu";
import { logout } from "@/app/actions/auth";
import { Button } from "@/components/ui";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { roleLabel } from "@/lib/auth/roles";
import { authContext, getCurrentUser } from "@/lib/auth/session";
import { api, type ApiAdminSidebarCounts } from "@/lib/api";
import { ADMIN_NAV } from "@/lib/navigation";

/** Sidebar link -> the actionable count shown next to it. */
const SIDEBAR_BADGES: Record<string, keyof ApiAdminSidebarCounts> = {
  "/admin/appeals": "appeals",
  "/admin/registrations": "runners",
  "/admin/volunteers": "volunteers",
  "/admin/influencers": "influencers",
  "/admin/teams": "teams",
  "/admin/schools": "schools",
  "/admin/corporates": "corporates",
  "/admin/sponsors": "sponsors",
  "/admin/sponsor-deals": "sponsorDeals",
  "/admin/vendors": "vendors",
  "/admin/tourism": "tourism",
  "/admin/bookings": "bookings",
  "/admin/support": "support",
  "/admin/moderation-reports": "moderationReports",
  "/admin/chat-reports": "chatReports",
  "/admin/communities": "communities",
};

/** Live counts for the admin sidebar; the sidebar still renders (without counts) if they cannot be loaded. */
async function loadSidebarCounts(): Promise<ApiAdminSidebarCounts | null> {
  const ctx = await authContext();
  if (!ctx) return null;
  const res = await api.admin.sidebarCounts(ctx).catch(() => null);
  if (res?.success && res.data) return res.data;
  const fallback = await api.admin.appealsSummary(ctx).catch(() => null);
  if (!fallback?.success || !fallback.data) return null;
  return {
    appeals: fallback.data.total,
    runners: fallback.data.lateEntry,
    volunteers: fallback.data.volunteer,
    influencers: 0,
    teams: 0,
    schools: 0,
    corporates: 0,
    sponsors: fallback.data.sponsorOffers,
    vendors: 0,
    tourism: fallback.data.tourismPackages ?? 0,
    bookings: 0,
    support: 0,
    chatReports: 0,
    communities: fallback.data.memberLimit,
  };
}

/**
 * Admin console shell (sidebar, top bar). The staff-only gate is in the parent admin/layout.tsx;
 * signed-out visitors get no shell, and the page itself redirects them to /login with its own URL.
 */
export default async function AdminConsoleLayout({ children }: Readonly<{ children: ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) return children;
  const counts = await loadSidebarCounts();
  const items = ADMIN_NAV.filter((item) => !item.hidden).map((item) => {
    const key = SIDEBAR_BADGES[item.href];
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
