import { ADMIN_NAV } from "./adminNav";
import type { NavIconKey } from "./icons";
import { ROLE_KEY, roleNavItems } from "./roleNav";
import type { DashNavItem } from "./types";

/** Roles that use the admin console as their portal. */
const STAFF = new Set(["SUPER_ADMIN"]);

export interface MemberRoute {
  href: string;
  label: string;
  icon: NavIconKey;
}

/** Centre navigation of the signed-in header. Races is the default landing page. */
export const MEMBER_ROUTES: MemberRoute[] = [
  { href: "/feed", label: "Feed", icon: "news" },
  { href: "/training", label: "Training", icon: "training" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/community", label: "Community", icon: "community" },
  { href: "/tourism", label: "Tourism", icon: "compass" },
  { href: "/results", label: "Results", icon: "trophy" },
  { href: "/media", label: "Media", icon: "camera" },
];

const STATUS_ROUTE: MemberRoute = { href: "/status", label: "Status", icon: "status" };

/** The header routes for this person: runners also get Status, right after Feed. */
export function memberRoutes(role?: string | null): MemberRoute[] {
  return role === "RUNNER" ? [MEMBER_ROUTES[0], STATUS_ROUTE, ...MEMBER_ROUTES.slice(1)] : MEMBER_ROUTES;
}

/** The routes with their own tab in the phone bottom bar, in order. The others sit under "More". */
const PHONE_TABS = ["/feed", "/training", "/chat", "/community"];
export const PHONE_PRIMARY_ROUTES: MemberRoute[] = PHONE_TABS.map((href) => MEMBER_ROUTES.find((r) => r.href === href)!);
export const phoneMoreRoutes = (role?: string | null): MemberRoute[] => memberRoutes(role).filter((r) => !PHONE_TABS.includes(r.href));

/** Where signed-in users land by default (login, logo). */
export const MEMBER_HOME = "/feed";

/** True when `pathname` is the route or sits under it. */
export function isMemberRouteActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const isStaffRole = (role?: string | null): boolean => !!role && STAFF.has(role);

/** The links shown under "Portal" in the profile menu: the admin console for staff, the role's dashboard otherwise. */
export function portalItems(role?: string | null): DashNavItem[] {
  if (isStaffRole(role)) return ADMIN_NAV.filter((i) => !i.hidden);
  const key = role ? ROLE_KEY[role] : undefined;
  return key ? roleNavItems(key, role) : [];
}

/** Where "Profile settings" goes: admin settings for staff, the role's own profile page, else the dashboard dispatcher. */
export function profileSettingsHref(role?: string | null): string {
  if (isStaffRole(role)) return "/admin/settings";
  const key = role ? ROLE_KEY[role] : undefined;
  if (!key) return "/dashboard";
  const profile = roleNavItems(key, role).find((i) => i.href.startsWith("/dashboard/") && i.href.endsWith("/profile"));
  return profile?.href ?? "/dashboard";
}

/** Portal items grouped by their sidebar heading, in order of first appearance. */
export function groupPortal(items: DashNavItem[]): { group: string; items: DashNavItem[] }[] {
  const groups: { group: string; items: DashNavItem[] }[] = [];
  for (const item of items) {
    const name = item.group ?? "";
    let g = groups.find((x) => x.group === name);
    if (!g) {
      g = { group: name, items: [] };
      groups.push(g);
    }
    g.items.push(item);
  }
  return groups;
}
