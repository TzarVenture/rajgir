"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS } from "@/lib/navigation/icons";
import { MEMBER_HOME, PHONE_PRIMARY_ROUTES, isMemberRouteActive, memberRoutes, phoneMoreRoutes, type MemberRoute } from "@/lib/navigation/memberNav";
import type { HeaderUser } from "./HeaderAuth";
import { NotificationBell } from "./NotificationBell";
import { ProfileMenu } from "./ProfileMenu";
import { ChatUnreadBadge } from "@/components/chat/ChatUnreadBadge";

/** Desktop height of the member header in px (2px gold line + 72px row + 1px border). Dashboard sidebars sit below it: keep in sync with the `lg:top-[75px]` classes in DashboardShell. */
export const MEMBER_HEADER_HEIGHT = 75;

/** Gold underline shared by every route link: shown on the active route, slides in on hover. */
const UNDERLINE =
  "after:absolute after:h-[2px] after:rounded-full after:bg-[#C78A12] after:transition-transform after:duration-200";
const routeTone = (active: boolean) =>
  active ? "text-[#8A5A06] after:scale-x-100" : "text-[#3D3526] after:scale-x-0 hover:text-[#8A5A06] hover:after:scale-x-100";

/** One tab of the phone bar: icon above a small label. */
function TabContent({ route, active }: { route: Pick<MemberRoute, "href" | "label" | "icon">; active: boolean }) {
  const Icon = NAV_ICONS[route.icon];
  return (
    <>
      <span className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-[#FBEFD3]" : "group-hover:bg-[#FBF5E8]"}`}>
        <Icon className="h-5 w-5" aria-hidden />
        {route.href === "/chat" ? (
          <span className="absolute -right-1 -top-1">
            <ChatUnreadBadge />
          </span>
        ) : null}
      </span>
      <span className="max-w-full truncate leading-[1.3]">{route.label}</span>
    </>
  );
}

const tabTone = (active: boolean) =>
  `group flex h-full w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-[clamp(10px,3.1vw,11px)] font-semibold transition-colors ${active ? "text-[#8A5A06]" : "text-[#6B6152] hover:text-[#8A5A06]"}`;

/**
 * Header shown once someone is signed in: logo, the member routes (Races, Feed, Training, Chat, ...),
 * notifications and the profile menu. The routes look the same on every screen (icon + uppercase label, gold
 * underline on the active one):
 *  - laptop/desktop (md+): inline in the header row, centred on lg+ (slightly tighter between md and lg so they fit);
 *  - phone and small tablet (below md): a fixed bottom tab bar, icon above a small label, like a native app. It holds
 *    four routes; the rest open from "More".
 */
export default function MemberHeader({ user, hasPreviewBanner = false }: { user: HeaderUser; hasPreviewBanner?: boolean }) {
  const pathname = usePathname();
  // "More" is open only on the page where it was opened, so following one of its links closes it.
  const [moreOpenOn, setMoreOpenOn] = useState<string | null>(null);
  const moreOpen = moreOpenOn === pathname;
  const routes = memberRoutes(user.role);
  const moreRoutes = phoneMoreRoutes(user.role);
  const moreActive = moreRoutes.some((r) => isMemberRouteActive(r.href, pathname));

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  return (
    <>
      <header className={`z-40 w-full border-b border-[#EFE6D2] bg-white print:hidden ${hasPreviewBanner ? "sticky top-9" : "sticky top-0"}`}>
        <div aria-hidden className="h-[2px] bg-gradient-to-r from-[#F5D98B] via-[#C78A12] to-[#F5D98B]" />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 items-center justify-between gap-3 sm:h-16 lg:grid lg:h-[72px] lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
            <Link href={MEMBER_HOME} aria-label="Rajgir Marathon home" className="group flex shrink-0 items-center focus:outline-none lg:justify-self-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/rajgir_new_logo.png" alt="Rajgir Marathon Logo" className="h-10 w-auto object-contain transition-transform duration-200 group-hover:scale-105 sm:h-11 lg:h-[54px]" />
            </Link>

            {/* md and up: routes inline, in the same row as the logo and profile */}
            <nav aria-label="Member" className="hidden items-center gap-0.5 md:flex lg:gap-1">
              {routes.map((r) => {
                const Icon = NAV_ICONS[r.icon];
                const active = isMemberRouteActive(r.href, pathname);
                return (
                  <Link
                    key={r.href}
                    href={r.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex items-center gap-2 whitespace-nowrap rounded-full px-1.5 py-2 text-[11px] font-bold uppercase tracking-normal transition-colors after:inset-x-1.5 after:-bottom-[3px] lg:px-2.5 lg:text-[13px] lg:after:inset-x-2.5 xl:px-3 xl:after:inset-x-3 ${UNDERLINE} ${routeTone(active)}`}
                  >
                    <Icon className="hidden h-[18px] w-[18px] xl:block" aria-hidden />
                    {r.label}
                    {r.href === "/chat" ? <ChatUnreadBadge /> : null}
                  </Link>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5 lg:justify-self-end">
              <NotificationBell role={user.role} />
              <ProfileMenu name={user.name} role={user.role} status={user.status} avatarUrl={user.avatarUrl} />
            </div>
          </div>
        </div>

      </header>

      {/* Below md: a fixed tab bar at the bottom of the screen (the standard phone pattern), so the top header stays a
          single clean row. globals.css pads the page bottom while this bar is present ([data-member-tabbar]). */}
      {moreOpen ? <div aria-hidden className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setMoreOpenOn(null)} /> : null}
      <nav
        aria-label="Member"
        data-member-tabbar
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EFE6D2] bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(43,36,23,0.06)] backdrop-blur md:hidden print:hidden"
      >
        {moreOpen ? (
          <ul id="member-more" className="mx-auto grid max-w-xl grid-cols-4 gap-y-2 border-b border-[#EFE6D2] px-1 py-3">
            {moreRoutes.map((r) => {
              const active = isMemberRouteActive(r.href, pathname);
              return (
                <li key={r.href} className="min-w-0">
                  <Link href={r.href} aria-current={active ? "page" : undefined} onClick={() => setMoreOpenOn(null)} className={tabTone(active)}>
                    <TabContent route={r} active={active} />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 px-1">
          {PHONE_PRIMARY_ROUTES.map((r) => {
            const active = isMemberRouteActive(r.href, pathname);
            return (
              <li key={r.href} className="min-w-0">
                <Link href={r.href} aria-current={active ? "page" : undefined} className={tabTone(active)}>
                  <TabContent route={r} active={active} />
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button type="button" aria-expanded={moreOpen} aria-controls="member-more" onClick={() => setMoreOpenOn(moreOpen ? null : pathname)} className={tabTone(moreActive || moreOpen)}>
              <TabContent route={{ href: "more", label: "More", icon: "menu" }} active={moreActive || moreOpen} />
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
