"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LuAward,
  LuBookOpen,
  LuBuilding2,
  LuChevronLeft,
  LuClipboardCheck,
  LuClipboardList,
  LuClock,
  LuFootprints,
  LuGraduationCap,
  LuHotel,
  LuHouse,
  LuIdCard,
  LuLayoutDashboard,
  LuLifeBuoy,
  LuMegaphone,
  LuReceipt,
  LuShieldAlert,
  LuSiren,
  LuSparkles,
  LuStore,
  LuTimer,
  LuUserRound,
  LuUsers,
} from "react-icons/lu";
import { cn } from "@/components/ui";
import { NAV_ICONS, type NavIconKey } from "@/lib/navigation/icons";

const ICONS = {
  overview: LuLayoutDashboard,
  registration: LuClipboardList,
  help: LuLifeBuoy,
  home: LuHouse,
  bib: LuIdCard,
  splits: LuTimer,
  medical: LuShieldAlert,
  training: LuFootprints,
  certificate: LuAward,
  invoice: LuReceipt,
  shift: LuClock,
  badge: LuIdCard,
  checklist: LuClipboardCheck,
  incidents: LuShieldAlert,
  sop: LuBookOpen,
  sos: LuSiren,
  profile: LuUserRound,
  deliverables: LuClipboardCheck,
  brand: LuSparkles,
  pass: LuIdCard,
  media: LuMegaphone,
  users: LuUsers,
  building: LuBuilding2,
  school: LuGraduationCap,
  stall: LuStore,
  hotel: LuHotel,
} as const;

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS | NavIconKey;
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href.includes("#")) return false;
  if (
    href === "/dashboard" ||
    href === "/dashboard/runner" ||
    href === "/dashboard/volunteer" ||
    href === "/dashboard/influencer" ||
    href === "/dashboard/team" ||
    href === "/dashboard/corporate" ||
    href === "/dashboard/school" ||
    href === "/dashboard/sponsor" ||
    href === "/dashboard/vendor" ||
    href === "/dashboard/tourism"
  ) {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Only the closest match is active, so /dashboard/communities/new does not also light up /dashboard/communities. */
function activeHref(items: DashboardNavItem[], pathname: string): string | null {
  let best: string | null = null;
  for (const item of items) if (isActive(pathname, item.href) && (!best || item.href.length > best.length)) best = item.href;
  return best;
}

function NavList({
  items,
  pathname,
  collapsed = false,
  onNavigate,
}: {
  items: DashboardNavItem[];
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const current = activeHref(items, pathname);
  return (
    <nav aria-label="Dashboard">
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon in ICONS ? ICONS[item.icon as keyof typeof ICONS] : NAV_ICONS[item.icon as NavIconKey];
          const active = item.href === current;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-btn text-sm font-semibold transition-all duration-200",
                  collapsed ? "justify-center px-2" : "gap-3 px-3",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                  active ? "bg-brand-red-light text-brand-red-dark" : "text-charcoal-700 hover:bg-charcoal-100"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span
                  className={cn(
                    "whitespace-nowrap overflow-hidden transition-all duration-200",
                    collapsed ? "w-0 opacity-0" : "w-auto opacity-100"
                  )}
                >
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Body of every ROLE dashboard (runner, volunteer, ...; the admin console has its own full-page DashboardShell):
 * a single unified collapsible sidebar across all screen sizes with a circular edge toggle.
 * Starts expanded on desktop (lg+) and compact icon-rail on mobile/tablet (< lg).
 */
export function PortalShell({ items, children }: { items: DashboardNavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);

  useEffect(() => {
    // Collapse the mobile overlay on navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  return (
    <div className="relative flex flex-1 bg-surface-soft text-charcoal-900">
      {/* Backdrop when expanded on mobile/tablet so tapping outside closes it */}
      <button
        type="button"
        tabIndex={mobileOpen ? 0 : -1}
        aria-label="Close sidebar"
        aria-hidden={!mobileOpen}
        onClick={() => setMobileOpen(false)}
        className={cn(
          "fixed inset-0 z-20 bg-charcoal-900/35 transition-opacity duration-300 ease-out lg:hidden",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Spacer on tablets (sm..lg) so expanding the sidebar overlays content instead of squishing it */}
      <div className="hidden w-[64px] shrink-0 sm:block lg:hidden" aria-hidden />

      {/* Unified collapsible sidebar for all screen sizes */}
      <aside
        className={cn(
          "flex flex-col bg-white transition-[width] duration-300 ease-in-out",
          // Mobile/tablet (< lg): anchored flush to top-0 of PortalShell; collapses to w-0 on phones so cards get full width
          "absolute inset-y-0 left-0 z-30",
          mobileOpen
            ? "w-[252px] border-r border-charcoal-200 shadow-2xl"
            : "w-0 border-r-0 sm:w-[64px] sm:border-r sm:border-charcoal-200",
          // Desktop (lg+): sticky beside content under 75px MemberHeader
          "lg:sticky lg:top-[75px] lg:bottom-auto lg:left-auto lg:z-10 lg:h-[calc(100vh-75px)] lg:shrink-0 lg:border-r lg:border-charcoal-200 lg:shadow-none",
          desktopOpen ? "lg:w-[252px]" : "lg:w-[74px]"
        )}
      >
        <div className="flex flex-1 flex-col">
          {/* Mobile/tablet edge toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={mobileOpen}
            title={mobileOpen ? "Collapse sidebar" : "Expand sidebar"}
            className={cn(
              "absolute z-10 flex h-8 w-8 items-center justify-center rounded-full border border-charcoal-200 bg-white text-charcoal-600 shadow-sm transition-all duration-300 hover:border-brand-red hover:text-brand-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red lg:hidden",
              mobileOpen ? "-right-3.5 top-5 h-7 w-7" : "left-3 top-2.5 sm:left-auto sm:-right-3.5 sm:top-5 sm:h-7 sm:w-7"
            )}
          >
            <LuChevronLeft
              className={cn("h-4 w-4 transition-transform duration-300", !mobileOpen && "rotate-180")}
              aria-hidden
            />
          </button>

          {/* Desktop edge toggle */}
          <button
            type="button"
            onClick={() => setDesktopOpen((v) => !v)}
            aria-label={desktopOpen ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={desktopOpen}
            title={desktopOpen ? "Collapse sidebar" : "Expand sidebar"}
            className="absolute -right-3.5 top-5 z-10 hidden h-7 w-7 items-center justify-center rounded-full border border-charcoal-200 bg-white text-charcoal-600 shadow-sm transition-colors hover:border-brand-red hover:text-brand-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red lg:flex"
          >
            <LuChevronLeft
              className={cn("h-4 w-4 transition-transform duration-300", !desktopOpen && "rotate-180")}
              aria-hidden
            />
          </button>

          <div
            className={cn(
              "flex-1 overflow-y-auto overflow-x-hidden transition-opacity duration-200 lg:p-3 lg:pt-3",
              mobileOpen ? "p-3 pt-3 opacity-100" : "p-0 opacity-0 sm:p-2.5 sm:pt-3 sm:opacity-100 lg:opacity-100"
            )}
          >
            <div className="lg:hidden">
              <NavList items={items} pathname={pathname} collapsed={!mobileOpen} onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="hidden lg:block">
              <NavList items={items} pathname={pathname} collapsed={!desktopOpen} />
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <main className="mx-auto w-full max-w-[1440px] px-3 pb-6 pt-12 sm:p-5 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
