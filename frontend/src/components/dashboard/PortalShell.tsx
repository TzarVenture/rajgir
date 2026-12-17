"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import { CommandPalette } from "@/components/dashboard/CommandPalette";
import { PortalAccountMenu } from "@/components/dashboard/PortalAccountMenu";
import { cn } from "@/components/ui";
import { isPortalActive, type PortalNavGroup, type PortalNavItem } from "@/lib/navigation/portalNav";

export interface PortalUser {
  name: string;
  role: string;
  roleLabel: string;
  email?: string | null;
  avatarUrl?: string | null;
}

function daysUntil(iso: string, now: number): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));
}

/**
 * Frame of every role portal: a dark navigation rail (collapsible on desktop, a drawer below lg), a slim top bar with
 * breadcrumbs, command search, race countdown and notifications, and the page content. Replaces the public site header
 * on dashboard routes.
 */
export function PortalShell({
  groups,
  menu,
  user,
  raceIso,
  children,
}: {
  groups: PortalNavGroup[];
  menu: PortalNavItem[];
  user: PortalUser;
  raceIso: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [locked, setLocked] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [now, setNow] = useState<number | null>(null);

  const toggleSidebar = () => {
    if (locked) {
      setLocked(false);
      setHovered(false);
    } else {
      setLocked(true);
      setHovered(false);
    }
  };

  useEffect(() => {
    // Close the drawer after navigating.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const flat = useMemo(() => [...groups.flatMap((g) => g.items), ...menu], [groups, menu]);
  const paletteGroups = useMemo(() => [...groups, { label: "Account", items: menu }], [groups, menu]);
  // Nested routes match several items (/a and /a/b): the longest href is the real one.
  const activeHref = flat
    .filter((i) => isPortalActive(pathname, i.href))
    .reduce<string | null>((best, i) => (best === null || i.href.length > best.length ? i.href : best), null);
  const active = flat.find((i) => i.href === activeHref);
  const overview = groups[0]?.items[0];
  const days = now == null ? null : daysUntil(raceIso, now);

  const hoverOpen = !locked && hovered;

  return (
    <div className="pt-app" data-locked={locked} data-hover-open={hoverOpen}>
      <aside
        className="pt-rail"
        data-open={mobileOpen}
        aria-label="Portal navigation"
        onMouseEnter={() => {
          if (!locked) setHovered(true);
        }}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="pt-rail__head">
          <Link href={overview?.href ?? "/dashboard"} className="pt-rail__brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rajgir_new_logo.png" alt="Rajgir Marathon" className="pt-rail__logo" />
            <span className="pt-rail__brand-text">Rajgir Marathon</span>
          </Link>
        </div>

        <div className="pt-rail__scroll">
          <nav aria-label="Dashboard">
            {[...groups, ...(menu.length ? [{ label: "Account", items: menu }] : [])].map((g) => (
              <div key={g.label} className="pt-rail__group">
                <p className="pt-rail__label">{g.label}</p>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 2 }}>
                  {g.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="pt-nav"
                        aria-current={item.href === activeHref ? "page" : undefined}
                      >
                        <PortalIcon name={item.icon} size={20} />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="pt-rail__foot">
          <button
            type="button"
            className="pt-rail__toggle pt-desktop-only"
            onClick={toggleSidebar}
            aria-pressed={locked}
            aria-label={locked ? "Collapse sidebar" : "Lock sidebar open"}
            title={locked ? "Collapse sidebar" : "Lock sidebar open"}
          >
            <PortalIcon name="chevron" size={18} style={{ transform: locked ? "rotate(180deg)" : "none" }} />
            <span>{locked ? "Collapse" : "Pin sidebar"}</span>
          </button>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setMobileOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 35, background: "transparent", border: 0 }}
        />
      ) : null}

      <div className="pt-main">
        <header className="pt-top">
          <button
            type="button"
            className={cn("pt-iconbtn", "pt-mobile-only")}
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Open menu"
            aria-expanded={mobileOpen}
          >
            <PortalIcon name="menu" size={20} />
          </button>

          <nav className="pt-crumbs" aria-label="Breadcrumb">
            <Link href={overview?.href ?? "/dashboard"}>{user.roleLabel}</Link>
            {active && active.href !== overview?.href ? (
              <>
                <PortalIcon name="chevron" size={14} />
                <span aria-current="page">{active.label}</span>
              </>
            ) : (
              <>
                <PortalIcon name="chevron" size={14} />
                <span aria-current="page">Overview</span>
              </>
            )}
          </nav>

          <div className="pt-top__tools">
            <button type="button" className="pt-search" onClick={() => setPaletteOpen(true)} aria-label="Search pages">
              <PortalIcon name="search" size={16} />
              Search pages
              <span className="pt-kbd">Ctrl K</span>
            </button>
            <button type="button" className="pt-iconbtn pt-mobile-only" onClick={() => setPaletteOpen(true)} aria-label="Search pages">
              <PortalIcon name="search" size={20} />
            </button>

            {days != null ? (
              <p className="pt-countdown" title="Days until race day">
                Race day in <strong>{days}</strong> {days === 1 ? "day" : "days"}
              </p>
            ) : null}

            <NotificationBell role={user.role} portal />
            <span className="pt-top__rule" aria-hidden />
            <PortalAccountMenu
              name={user.name}
              email={user.email}
              roleLabel={user.roleLabel}
              avatarUrl={user.avatarUrl}
              items={menu}
              activeHref={activeHref}
            />
          </div>
        </header>

        <main className="pt-content" id="main">
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} groups={paletteGroups} />
    </div>
  );
}
