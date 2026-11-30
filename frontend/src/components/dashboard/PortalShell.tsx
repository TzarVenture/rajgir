"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LuAward,
  LuBookOpen,
  LuBuilding2,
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
  LuMenu,
  LuReceipt,
  LuShieldAlert,
  LuSiren,
  LuSparkles,
  LuStore,
  LuTimer,
  LuUserRound,
  LuUsers,
  LuX,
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

function NavList({ items, pathname, onNavigate }: { items: DashboardNavItem[]; pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Dashboard">
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon in ICONS ? ICONS[item.icon as keyof typeof ICONS] : NAV_ICONS[item.icon as NavIconKey];
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-btn px-3 text-sm font-semibold transition-colors",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                  active ? "bg-brand-red-light text-brand-red-dark" : "text-charcoal-700 hover:bg-charcoal-100"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Body of every ROLE dashboard (runner, volunteer, ...; the admin console has its own full-page DashboardShell): a sticky section sidebar beside the page content.
 * The site header and footer are rendered by the layouts around it (the same SiteHeader / SiteFooter as every other page),
 * so this component draws no top bar or footer of its own. Below lg the sidebar becomes a slide-in drawer opened from a slim bar.
 */
export function PortalShell({ items, children }: { items: DashboardNavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = items.find((i) => isActive(pathname, i.href));

  useEffect(() => {
    // Close the drawer on navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="flex flex-1 bg-surface-soft text-charcoal-900">
      {/* Desktop sidebar: sticky under the 75px member header (MEMBER_HEADER_HEIGHT) */}
      <aside className="sticky top-[75px] hidden h-[calc(100vh-75px)] w-[248px] shrink-0 flex-col border-r border-charcoal-200 bg-white lg:flex">
        <div className="flex-1 overflow-y-auto p-4">
          <NavList items={items} pathname={pathname} />
        </div>
      </aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 h-full w-full cursor-default bg-charcoal-900/40" onClick={() => setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="Dashboard menu" className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-white">
            <div className="flex h-[60px] items-center justify-between border-b border-charcoal-200 px-4">
              <p className="font-barlow text-xl font-bold uppercase text-charcoal-900">Dashboard</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center rounded-btn text-charcoal-700 hover:bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red"
              >
                <LuX className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <NavList items={items} pathname={pathname} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        {/* Below lg: slim bar that opens the section menu */}
        <div className="flex items-center gap-3 border-b border-charcoal-200 bg-white px-4 py-2 lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open dashboard menu"
            aria-expanded={open}
            className="flex h-10 items-center gap-2 rounded-btn border border-charcoal-200 px-3 text-sm font-semibold text-charcoal-800 hover:bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red"
          >
            <LuMenu className="h-5 w-5" aria-hidden />
            Menu
          </button>
          {current ? <p className="min-w-0 truncate text-sm font-semibold text-charcoal-600">{current.label}</p> : null}
        </div>

        <main className="mx-auto w-full max-w-[1440px] p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
