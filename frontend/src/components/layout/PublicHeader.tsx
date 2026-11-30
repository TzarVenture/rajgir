"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FaBars, FaTimes, FaUserCircle } from "react-icons/fa";
import { LuSearch } from "react-icons/lu";
import { DEAD_ZONE, TOP_ZONE, nextMenuVisible } from "@/lib/headerScroll";
import { useHeaderUser } from "@/components/layout/HeaderAuth";
import { MegaNav } from "./MegaMenu";
import { MobileDrawer } from "./MobileDrawer";
import { NotificationBell } from "./NotificationBell";
import { AvatarMenu } from "./AvatarMenu";
import { UtilityBar } from "./UtilityBar";
import { useRegisterSearch, useSearch } from "@/components/search/SearchContext";
import { SearchBox } from "@/components/search/SearchBox";

/** Auth buttons: same height and shape, text only. Log in is a fine ink outline that fills on hover; Sign up is solid brand red. */
const PILL_BASE =
  "group inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 font-manrope text-[13px] font-bold tracking-wide transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C78A12]";
const LOGIN_PILL = `${PILL_BASE} border border-[#212121]/80 bg-transparent text-[#212121] hover:border-[#212121] hover:bg-[#212121] hover:text-white`;
const SOLID_PILL = `${PILL_BASE} border border-[#C8141C] bg-[#E31B23] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-[#C8141C]`;

/** Height of the menu row (row 3) including its top border; the in-flow spacer reserves exactly this much at the top of the page. */
const MENU_ROW = "h-[41px]";

const STAFF_ROLES = new Set(["ORGANIZER", "SUPER_ADMIN"]);

interface PublicHeaderProps {
  /** If a preview top banner is rendered above the header, pass hasPreviewBanner=true */
  hasPreviewBanner?: boolean;
}

/**
 * Three-row public header.
 *  Row 1 (desktop): countdown, help, quick links, language, account (UtilityBar, unchanged).
 *  Row 2: logo on the left, self-typing search bar in the centre, Log in / Sign up on the right.
 *  Row 3 (desktop): the whole menu, one mega menu per journey stage (MegaNav).
 *  Tablet and phone: compact bar (logo, search, account, menu) with the search bar on its own row from `sm` up;
 *  the drawer carries the whole navigation.
 * All links come from lib/navigation (publicNav, megaMenu, audiences).
 */
export default function PublicHeader({ hasPreviewBanner = false }: PublicHeaderProps) {
  const pathname = usePathname();
  const user = useHeaderUser();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuVisible, setMenuVisible] = useState(true);
  const [phoneSearch, setPhoneSearch] = useState(false);
  const lastY = useRef(0);
  const menuOpen = useRef(false);
  const menuShown = useRef(true);

  const { open: openSearch } = useSearch();
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const onMenuOpenChange = useCallback((open: boolean) => {
    menuOpen.current = open;
    if (open) {
      menuShown.current = true;
      setMenuVisible(true);
    }
  }, []);

  // One passive, rAF-throttled scroll handler: the shadow flag and the menu row's show/hide rule (lib/headerScroll).
  useEffect(() => {
    let raf = 0;
    lastY.current = window.scrollY;
    const run = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 20);
      // Decide outside a state updater: updaters can run later (and twice in dev), after lastY has moved on.
      const next = nextMenuVisible({ visible: menuShown.current, y, lastY: lastY.current, menuOpen: menuOpen.current });
      menuShown.current = next;
      setMenuVisible(next);
      if (y <= TOP_ZONE || Math.abs(y - lastY.current) >= DEAD_ZONE) lastY.current = y;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Close the mobile drawer and the phone search row on route change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    setPhoneSearch(false);
  }, [pathname]);

  // "Open search" (Ctrl/Cmd+K, drawer item): on phones there is no always-visible field, so expand the row.
  useRegisterSearch(() => {
    if (typeof window === "undefined" || window.innerWidth >= 640) return false;
    setPhoneSearch(true);
    return true;
  });

  const isStaff = user?.role ? STAFF_ROLES.has(user.role) : false;
  const dashboardHref = isStaff ? "/admin/dashboard" : "/dashboard";

  return (
    <>
      {/* Row 1: very top bar. Normal page flow (not sticky): it scrolls away with the page and is back only at the very top. */}
      <UtilityBar user={user} />

      <header className={`z-40 w-full ${hasPreviewBanner ? "sticky top-9" : "sticky top-0"}`}>
        {/* Heritage gold hairline, pinned with row 2 */}
        <div aria-hidden className="relative z-10 h-[2px] bg-gradient-to-r from-[#F5D98B] via-[#C78A12] to-[#F5D98B]" />

        {/* Row 2: logo | search | auth (always visible, solid white) */}
        <div className={`relative z-10 border-b border-[#EFE6D2] bg-white transition-shadow duration-300 ${scrolled && !menuVisible ? "shadow-[0_4px_12px_rgba(60,40,10,0.05)]" : ""}`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-3 xl:grid xl:h-[76px] xl:grid-cols-[1fr_minmax(0,560px)_1fr] xl:gap-8">
            {/* Brand: the same logo as the Coming Soon page, logo only (no text) */}
            <Link href="/" aria-label="Rajgir Marathon home" className="group flex shrink-0 items-center focus:outline-none xl:justify-self-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/rajgir_new_logo.png"
                alt="Rajgir Marathon Logo"
                className="h-12 w-auto object-contain transition-transform duration-200 group-hover:scale-105 xl:h-[60px]"
              />
            </Link>

            {/* Desktop search */}
            <div className="hidden xl:block">
              <SearchBox typing shortcut />
            </div>

            {/* Desktop actions */}
            <div className="hidden shrink-0 items-center gap-2.5 xl:flex xl:justify-self-end">
              {user ? (
                <Link href={dashboardHref} className={SOLID_PILL}>
                  {isStaff ? "Admin console" : "My dashboard"}
                </Link>
              ) : (
                <>
                  <Link href="/login" className={LOGIN_PILL}>
                    Log in
                  </Link>
                  <Link href="/signup" className={SOLID_PILL}>
                    Sign up
                  </Link>
                </>
              )}
            </div>

            {/* Mobile / tablet cluster */}
            <div className="flex shrink-0 items-center gap-1.5 xl:hidden">
              <button
                type="button"
                onClick={() => setPhoneSearch((o) => !o)}
                aria-label="Search"
                aria-expanded={phoneSearch}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6] text-[#111827] transition-colors hover:bg-[#E5E7EB] hover:text-[#E31B23] sm:hidden"
              >
                <LuSearch className="text-lg" aria-hidden />
              </button>
              {user ? (
                <>
                  <NotificationBell role={user.role} />
                  <AvatarMenu name={user.name} role={user.role} status={user.status} compact />
                </>
              ) : (
                <Link href="/login" aria-label="Log in" className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-b from-[#F0343C] to-[#CF1018] text-white transition-colors hover:from-[#E6252D] hover:to-[#B80E15]">
                  <FaUserCircle className="text-lg" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setMobileOpen((o) => !o)}
                aria-expanded={mobileOpen}
                aria-label="Toggle navigation menu"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F4F6] text-[#111827] transition-colors hover:bg-[#E5E7EB] hover:text-[#E31B23] focus:outline-none"
              >
                {mobileOpen ? <FaTimes className="text-lg" /> : <FaBars className="text-lg" />}
              </button>
            </div>
          </div>

          {/* Tablet: search on its own row */}
          <div className="hidden pb-3 sm:block xl:hidden">
            <SearchBox typing shortcut />
          </div>

          {/* Phone: the search icon expands this row (results open under it) */}
          {phoneSearch ? (
            <div className="rj-search-pop pb-3 sm:hidden">
              <SearchBox autoFocus placeholder="Search races, hotels, results…" />
            </div>
          ) : null}
        </div>
        </div>

        {/* Row 3: the whole menu (desktop). Hangs under row 2 and slides behind it when hidden, so nothing reflows. */}
        <div
          className={`absolute inset-x-0 top-full z-0 hidden border-b border-t border-[#EFE6D2] bg-white xl:block ${MENU_ROW} ${
            menuVisible ? "translate-y-0 opacity-100" : "pointer-events-none invisible -translate-y-full opacity-0"
          } ${scrolled ? "shadow-[0_4px_12px_rgba(60,40,10,0.05)]" : ""}`}
          style={{
            transitionProperty: "transform, opacity, visibility, box-shadow",
            transitionDuration: "300ms, 220ms, 0s, 300ms",
            transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
            transitionDelay: menuVisible ? "0s" : "0s, 0s, 300ms, 0s",
          }}
          aria-hidden={!menuVisible}
        >
          <div className="mx-auto flex h-full max-w-7xl items-center justify-center px-4 sm:px-6 lg:px-8">
            <MegaNav onOpenChange={onMenuOpenChange} />
          </div>
        </div>
      </header>

      {/* Keeps row 3's space at the top of the page (row 3 itself hangs over it) */}
      <div aria-hidden className={`hidden bg-white xl:block ${MENU_ROW}`} />

      <MobileDrawer open={mobileOpen} onClose={closeMobile} user={user} onSearch={openSearch} />
    </>
  );
}
