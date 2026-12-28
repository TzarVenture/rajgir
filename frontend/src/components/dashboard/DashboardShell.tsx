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
  LuLogOut,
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
import { logout } from "@/app/actions/auth";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { Badge, cn } from "@/components/ui";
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
  group?: string;
  /** Items waiting behind this link (for example open appeals); shown as a count when above 0. */
  badge?: number;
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

const SEEN_KEY = "rajgir:admin-sidebar-seen";

function NavList({
  items,
  pathname,
  collapsed = false,
  onNavigate,
  seen,
  onMarkSeen,
}: {
  items: DashboardNavItem[];
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  seen: Record<string, number>;
  onMarkSeen: (href: string, count: number) => void;
}) {
  // When nested entries both match (e.g. /admin/appeals and /admin/appeals/profiles), only the most specific is active.
  const activeHref = items
    .filter((i) => isActive(pathname, i.href))
    .reduce<string | null>((best, i) => (best === null || i.href.length > best.length ? i.href : best), null);
  const groups: { group: string; items: DashboardNavItem[] }[] = [];
  for (const item of items) {
    const name = item.group ?? "";
    let g = groups.find((x) => x.group === name);
    if (!g) {
      g = { group: name, items: [] };
      groups.push(g);
    }
    g.items.push(item);
  }

  return (
    <nav aria-label="Dashboard" className={collapsed ? "space-y-3" : "space-y-5"}>
      {groups.map((g) => (
        <div
          key={g.group || "_default"}
          className={collapsed ? "border-t border-charcoal-100 pt-2 first:border-t-0 first:pt-0" : undefined}
        >
          {g.group && !collapsed ? (
            <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-charcoal-400">{g.group}</p>
          ) : null}
          <ul className="space-y-1">
            {g.items.map((item) => {
              const Icon = item.icon in ICONS ? ICONS[item.icon as keyof typeof ICONS] : NAV_ICONS[item.icon as NavIconKey];
              const active = item.href === activeHref;
              const rawCount = item.badge ?? 0;
              const seenCount = seen[item.href] ?? 0;
              const unread = Math.max(0, rawCount - seenCount);
              const badge = unread > 0 ? (unread > 99 ? "99+" : String(unread)) : null;
              const label = badge ? `${item.label} (${badge} waiting)` : item.label;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => {
                      if (rawCount > 0) onMarkSeen(item.href, rawCount);
                      onNavigate?.();
                    }}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-10 items-center rounded-btn text-sm font-semibold transition-colors",
                      collapsed ? "justify-center px-0" : "gap-3 px-3",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                      active ? "bg-brand-red-light text-brand-red-dark" : "text-charcoal-700 hover:bg-charcoal-100"
                    )}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    {badge && !collapsed ? (
                      <span className="ml-auto shrink-0 rounded-full bg-brand-red px-1.5 text-[11px] font-bold leading-5 text-white tabular-nums" aria-hidden>
                        {badge}
                      </span>
                    ) : null}
                    {badge && collapsed ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand-red" aria-hidden /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="flex items-center rounded-btn focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/rajgir_new_logo.png" alt="Rajgir Marathon" className="h-9 w-auto object-contain" />
    </Link>
  );
}

export function DashboardShell({
  items,
  userName,
  userRole,
  roleLabel,
  logoutForm,
  headerTitle = "Participant dashboard",
  footerText = "Rajgir Marathon 2027 | Official participant portal | 1 user = 1 role policy enforced",
  logoHref = "/",
  publicSiteHref,
  children,
}: {
  items: DashboardNavItem[];
  userName: string;
  userRole?: string | null;
  roleLabel: string;
  logoutForm: ReactNode;
  headerTitle?: string;
  footerText?: string;
  logoHref?: string;
  publicSiteHref?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [seen, setSeen] = useState<Record<string, number>>({});

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SEEN_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, number>;
        if (parsed && typeof parsed === "object") setSeen(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const markSeen = (href: string, count: number) => {
    setSeen((prev) => {
      const next = { ...prev, [href]: count };
      try {
        window.localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Clamp seen counts down if server totals drop, and auto-clear the active route when visited.
  useEffect(() => {
    const active = items
      .filter((i) => isActive(pathname, i.href))
      .reduce<string | null>((best, i) => (best === null || i.href.length > best.length ? i.href : best), null);
    setSeen((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of items) {
        const raw = item.badge ?? 0;
        if (raw < (next[item.href] ?? 0)) {
          next[item.href] = raw;
          changed = true;
        }
        if (item.href === active && raw > 0 && (next[item.href] ?? 0) !== raw) {
          next[item.href] = raw;
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        window.localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [pathname, items]);

  const toggleMenu = () => {
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopOpen((v) => !v);
    } else {
      setOpen((v) => !v);
    }
  };

  useEffect(() => {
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
    <div className="min-h-screen bg-surface-soft text-charcoal-900">
      {/* Desktop sidebar (curtain toggle between 248px full & 72px clickable icon rail) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-charcoal-200 bg-white lg:flex",
          "transition-[width] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          desktopOpen ? "w-[248px]" : "w-[72px]"
        )}
      >
        <div
          className={cn(
            "flex h-[68px] shrink-0 items-center border-b border-charcoal-200",
            desktopOpen ? "gap-2.5 px-3.5" : "justify-center px-0"
          )}
        >
          <button
            type="button"
            onClick={toggleMenu}
            aria-label={desktopOpen ? "Close sidebar" : "Open sidebar"}
            title={desktopOpen ? "Close sidebar" : "Open sidebar"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-charcoal-700 transition-colors hover:bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red"
          >
            <LuMenu className="h-5 w-5" aria-hidden />
          </button>
          {desktopOpen ? <Logo href={logoHref} /> : null}
        </div>
        <div className={cn("flex-1 overflow-y-auto overflow-x-hidden", desktopOpen ? "p-4" : "p-2.5")}>
          <NavList items={items} pathname={pathname} collapsed={!desktopOpen} seen={seen} onMarkSeen={markSeen} />
        </div>
        <div className={cn("border-t border-charcoal-200 space-y-1.5", desktopOpen ? "px-4 py-3" : "p-2.5")}>
          <form action={logout}>
            <button
              type="submit"
              title="Sign out"
              aria-label="Sign out"
              className={cn(
                "flex min-h-10 w-full items-center rounded-btn text-sm font-semibold text-charcoal-700 transition-colors hover:bg-red-50 hover:text-brand-red-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                desktopOpen ? "gap-3 px-3" : "justify-center px-0"
              )}
            >
              <LuLogOut className="h-4.5 w-4.5 shrink-0" aria-hidden />
              {desktopOpen ? <span>Sign out</span> : null}
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile drawer (always mounted for smooth open/close transitions) */}
      <div
        aria-hidden={!open}
        className={cn(
          "fixed inset-0 z-50 transition-opacity duration-300 ease-out lg:hidden",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      >
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          aria-label="Close menu"
          className="absolute inset-0 h-full w-full cursor-default bg-charcoal-900/45"
          onClick={() => setOpen(false)}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard menu"
          className={cn(
            "absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-white shadow-2xl",
            "transition-[transform,opacity,clip-path] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,clip-path]",
            open
              ? "translate-x-0 opacity-100 [clip-path:inset(0_0_0_0)]"
              : "-translate-x-full opacity-0 [clip-path:inset(0_100%_0_0)]"
          )}
        >
          <div className="flex h-[68px] shrink-0 items-center gap-2.5 border-b border-charcoal-200 px-3.5">
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-charcoal-700 transition-colors hover:bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red"
            >
              <LuMenu className="h-5 w-5" aria-hidden />
            </button>
            <Logo href={logoHref} />
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <NavList items={items} pathname={pathname} onNavigate={() => setOpen(false)} seen={seen} onMarkSeen={markSeen} />
          </div>
          <div className="border-t border-charcoal-200 px-4 py-3">
            <form action={logout}>
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="flex min-h-10 w-full items-center gap-3 rounded-btn px-3 text-sm font-semibold text-charcoal-700 transition-colors hover:bg-red-50 hover:text-brand-red-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <LuLogOut className="h-4.5 w-4.5 shrink-0" aria-hidden />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      <div
        className={cn(
          "transition-[padding-left] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          desktopOpen ? "lg:pl-[248px]" : "lg:pl-[72px]"
        )}
      >
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-3 border-b border-charcoal-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMenu}
              aria-label="Open menu"
              title="Open sidebar"
              aria-expanded={open || desktopOpen}
              className="flex h-10 w-10 items-center justify-center rounded-btn text-charcoal-700 hover:bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red lg:hidden"
            >
              <LuMenu className="h-5 w-5" aria-hidden />
            </button>
            <div className="lg:hidden">
              <Logo href={logoHref} />
            </div>
            {headerTitle ? <p className="hidden font-barlow text-xl font-bold text-charcoal-900 lg:block">{headerTitle}</p> : null}
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell role={userRole} />
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-charcoal-100 text-charcoal-600">
                <LuUserRound className="h-5 w-5" aria-hidden />
              </span>
              <div className="hidden min-w-0 sm:block">
                <p className="max-w-[180px] truncate text-sm font-semibold leading-tight text-charcoal-900">{userName}</p>
                <Badge tone="brand" className="mt-1">
                  {roleLabel}
                </Badge>
              </div>
            </div>
            {logoutForm}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] p-4 lg:p-8">{children}</main>
        {footerText ? (
          <footer className="border-t border-charcoal-200 px-4 py-4 text-center text-xs text-charcoal-500 lg:px-8">
            {footerText}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
