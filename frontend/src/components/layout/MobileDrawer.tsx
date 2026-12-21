"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LuArrowRight, LuChevronDown, LuLogOut, LuX } from "react-icons/lu";
import { logout } from "@/app/actions/auth";
import { roleLabel } from "@/lib/auth/roles";
import { AUDIENCES, MEGA_MENUS, UTILITY_LINKS } from "@/lib/navigation";
import { TripMenuLive } from "./TripMenuLive";
import { NAV_ICONS } from "@/lib/navigation/icons";
import type { HeaderUser } from "./HeaderAuth";

const LANG_KEY = "rajgir_lang";
/** Participate (the role menu) first, then the other journey stages in their usual order. */
const MENUS = [...MEGA_MENUS.filter((m) => m.audiences), ...MEGA_MENUS.filter((m) => !m.audiences)];

/**
 * Mobile navigation drawer (below the xl breakpoint). A full-height sheet that slides in under the header bar:
 * the race countdown, the "I am a..." role grid, one accordion row per
 * journey stage, then help links and the language switch. The header bar's menu button is also its close button.
 */
export function MobileDrawer({ open, onClose, user }: { open: boolean; onClose: () => void; user: HeaderUser | null }) {
  const [section, setSection] = useState<string | null>(null);
  const [lang, setLang] = useState<"en" | "hi">("en");

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setSection(null);
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === "hi" || saved === "en") setLang(saved);
    } catch {
      /* storage unavailable */
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const toggle = (id: string) => setSection((s) => (s === id ? null : id));
  const pickLang = (next: "en" | "hi") => {
    setLang(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* ignore */
    }
  };
  const heading = "px-1 pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B7280]";

  return (
    <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label="Site menu">
      <button type="button" aria-label="Close menu" className="absolute inset-0 h-full w-full cursor-default bg-[#111827]/45" onClick={onClose} />
      <div className="rj-drawer-in absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl sm:max-w-[420px]">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#EFE6D2] px-4 sm:h-16">
          <span className="text-sm font-extrabold uppercase tracking-wider text-[#111827]">Menu</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#111827] transition-colors hover:bg-[#F3F4F6] hover:text-[#E31B23] focus:outline-none"
          >
            <LuX className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4">
          {user ? (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-[#F8F8F6] p-3">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-[#111827]">{user.name}</p>
                <p className="text-[13px] text-[#6B7280]">{roleLabel(user.role)}</p>
              </div>
              <Link href={user.role === "SUPER_ADMIN" ? "/admin/dashboard" : "/dashboard"} onClick={onClose} className="rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-[#111827] shadow-sm">
                Dashboard
              </Link>
            </div>
          ) : null}

          <div className="mb-5 divide-y divide-[#F0F0F0] rounded-xl border border-[#E5E7EB]">
            {MENUS.map((menu) => {
              const MenuIcon = NAV_ICONS[menu.icon];
              const isOpen = section === menu.id;
              return (
                <div key={menu.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggle(menu.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-[15px] font-semibold ${isOpen ? "text-[#E31B23]" : "text-[#111827]"}`}
                  >
                    <span className="flex items-center gap-3">
                      <MenuIcon className="h-5 w-5" aria-hidden />
                      {menu.label}
                    </span>
                    <LuChevronDown className={`h-4 w-4 text-[#6B7280] transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {isOpen ? (
                    <div className="bg-[#FAFAF8] px-2 pb-2">
                      {menu.audiences
                        ? AUDIENCES.map((a) => {
                            const Icon = NAV_ICONS[a.icon];
                            return (
                              <Link key={a.id} href={`/how-it-works/${a.id}`} onClick={onClose} className="flex min-h-12 items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-white">
                                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#E31B23]" aria-hidden />
                                <span className="min-w-0">
                                  <span className="block text-[14px] font-semibold leading-5 text-[#111827]">{a.title}</span>
                                  <span className="block text-[13px] leading-[18px] text-[#6B7280]">{a.tagline}</span>
                                </span>
                              </Link>
                            );
                          })
                        : menu.live === "tourism"
                        ? <TripMenuLive variant="mobile" onNavigate={onClose} />
                        : menu.columns.flatMap((c) => c.links).map((l) => {
                        const Icon = NAV_ICONS[l.icon];
                        return (
                          <Link key={`${l.href}|${l.title}`} href={l.href} onClick={onClose} className="flex min-h-12 items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-white">
                            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#6B7280]" aria-hidden />
                            <span className="min-w-0">
                              <span className="block text-[14px] font-semibold leading-5 text-[#111827]">{l.title}</span>
                              <span className="block text-[13px] leading-[18px] text-[#6B7280]">{l.description}</span>
                            </span>
                          </Link>
                        );
                      })}
                      <Link href={menu.featured.href} onClick={onClose} className="mt-1 flex min-h-11 items-center gap-2 px-2 text-[14px] font-semibold text-[#E31B23]">
                        {menu.featured.cta}
                        <LuArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <h2 className={heading}>Help</h2>
          <div className="mb-5 grid grid-cols-3 gap-2">
            {UTILITY_LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={onClose} className="flex min-h-11 items-center justify-center rounded-xl bg-[#F5F5F3] px-2 text-center text-[13px] font-semibold text-[#374151] hover:bg-[#EDEDEA]">
                {l.title}
              </Link>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] px-3 py-2.5">
            <span className="text-[14px] font-semibold text-[#111827]">Language</span>
            <div className="flex rounded-full bg-[#F3F4F6] p-0.5" role="group" aria-label="Language">
              {(["en", "hi"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => pickLang(code)}
                  aria-pressed={lang === code}
                  className={`h-8 min-w-12 rounded-full px-3 text-[13px] font-semibold ${lang === code ? "bg-white text-[#111827] shadow-sm" : "text-[#6B7280]"}`}
                >
                  {code === "en" ? "English" : "हिन्दी"}
                </button>
              ))}
            </div>
          </div>

          {user ? (
            <form action={logout} className="mt-3">
              <button type="submit" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white text-[14px] font-semibold text-[#4B5563]">
                <LuLogOut className="h-4 w-4" aria-hidden />
                Log out
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
