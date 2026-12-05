"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS } from "@/lib/navigation/icons";
import { MEMBER_HOME, MEMBER_ROUTES, isMemberRouteActive } from "@/lib/navigation/memberNav";
import type { HeaderUser } from "./HeaderAuth";
import { NotificationBell } from "./NotificationBell";
import { ProfileMenu } from "./ProfileMenu";
import { ChatUnreadBadge } from "@/components/chat/ChatUnreadBadge";

/** Desktop height of the member header in px (2px gold line + 72px row + 1px border). Dashboard sidebars sit below it: keep in sync with the `lg:top-[75px]` classes in DashboardShell. */
export const MEMBER_HEADER_HEIGHT = 75;

/**
 * Header shown once someone is signed in: logo on the left, the member routes (Chat, Community, Training, Races,
 * Results) in the centre, notifications and the profile menu on the right. Races is the default landing page.
 * On tablets and phones the routes move to a scrollable second row so nothing is hidden.
 */
export default function MemberHeader({ user, hasPreviewBanner = false }: { user: HeaderUser; hasPreviewBanner?: boolean }) {
  const pathname = usePathname();

  const routeClass = (active: boolean) =>
    `relative inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold uppercase tracking-wide transition-colors after:absolute after:inset-x-4 after:-bottom-[3px] after:h-[2px] after:rounded-full after:bg-[#C78A12] after:transition-transform after:duration-200 ${
      active ? "text-[#8A5A06] after:scale-x-100" : "text-[#3D3526] after:scale-x-0 hover:text-[#8A5A06] hover:after:scale-x-100"
    }`;

  return (
    <header className={`z-40 w-full border-b border-[#EFE6D2] bg-white ${hasPreviewBanner ? "sticky top-9" : "sticky top-0"}`}>
      <div aria-hidden className="h-[2px] bg-gradient-to-r from-[#F5D98B] via-[#C78A12] to-[#F5D98B]" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3 lg:grid lg:h-[72px] lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
          <Link href={MEMBER_HOME} aria-label="Rajgir Marathon home" className="group flex shrink-0 items-center focus:outline-none lg:justify-self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rajgir_new_logo.png" alt="Rajgir Marathon Logo" className="h-11 w-auto object-contain transition-transform duration-200 group-hover:scale-105 lg:h-[54px]" />
          </Link>

          <nav aria-label="Member" className="hidden items-center gap-1 lg:flex">
            {MEMBER_ROUTES.map((r) => {
              const Icon = NAV_ICONS[r.icon];
              const active = isMemberRouteActive(r.href, pathname);
              return (
                <Link key={r.href} href={r.href} aria-current={active ? "page" : undefined} className={routeClass(active)}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                  {r.label}
                  {r.href === "/chat" ? <ChatUnreadBadge /> : null}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 lg:justify-self-end">
            <NotificationBell role={user.role} />
            <ProfileMenu name={user.name} role={user.role} status={user.status} />
          </div>
        </div>
      </div>

      {/* Tablet / phone: the routes as a scrollable pill row */}
      <nav aria-label="Member" className="border-t border-[#F1EADB] lg:hidden">
        <ul className="mx-auto flex max-w-7xl gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {MEMBER_ROUTES.map((r) => {
            const Icon = NAV_ICONS[r.icon];
            const active = isMemberRouteActive(r.href, pathname);
            return (
              <li key={r.href} className="shrink-0">
                <Link
                  href={r.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide ${
                    active ? "border-[#C78A12] bg-[#FBF3E0] text-[#8A5A06]" : "border-[#E3D5B4] bg-white text-[#3D3526]"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {r.label}
                  {r.href === "/chat" ? <ChatUnreadBadge /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
