"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { LuCamera, LuChevronDown, LuLayoutDashboard, LuLogOut, LuSettings, LuTicket } from "react-icons/lu";
import { logout } from "@/app/actions/auth";
import { Badge } from "@/components/ui";
import { Avatar } from "@/components/profile/Avatar";
import { AvatarUploader } from "@/components/profile/AvatarUploader";
import type { BadgeTone } from "@/components/ui";
import { roleLabel } from "@/lib/auth/roles";
import { isStaffRole, profileSettingsHref } from "@/lib/navigation/memberNav";
import { useDismiss } from "./useDismiss";

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PENDING_APPROVAL: { label: "Pending approval", tone: "warning" },
  PENDING_ONBOARDING: { label: "Registration incomplete", tone: "warning" },
  SUSPENDED: { label: "Suspended", tone: "error" },
};

const ITEM = "flex items-center gap-3 rounded-btn px-3 py-2 text-sm font-medium text-charcoal-700 hover:bg-[#FBF3E0] hover:text-[#7A4F05] focus-visible:bg-[#FBF3E0] focus-visible:outline-none";

/**
 * Profile menu of the signed-in header: who you are, then three options: Portal (your dashboard, or the admin console for
 * staff), Profile settings and Log out. Opens under the avatar; no modal.
 */
export function ProfileMenu({ name, role, status, avatarUrl }: { name: string; role?: string | null; status?: string; avatarUrl?: string | null }) {
  const [open, setOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  const staff = isStaffRole(role);
  const settings = profileSettingsHref(role);
  const home = staff ? "/admin/dashboard" : "/dashboard";
  const st = status ? STATUS[status] : undefined;

  const onMenuKey = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (!items.length) return;
    event.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div ref={ref} className="relative" onKeyDown={onMenuKey}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Profile menu"
        className={`flex items-center gap-2 rounded-full border bg-white py-1 pl-1 pr-2.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C78A12] ${
          open ? "border-[#C78A12]" : "border-[#E3D5B4] hover:border-[#C78A12]"
        }`}
      >
        <Avatar name={name} src={avatarUrl} className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-[#F0343C] to-[#CF1018] text-xs font-bold text-white" />
        <span className="hidden max-w-[120px] truncate text-[13px] font-bold text-[#2B2417] sm:block">{name.split(" ")[0]}</span>
        <LuChevronDown className={`h-4 w-4 text-[#7A6A4F] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open ? (
        <div role="menu" aria-label="Profile" className="rj-search-pop absolute right-0 top-full z-[60] mt-2 w-[300px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[#EFE6D2] bg-white shadow-[0_8px_24px_rgba(60,40,10,0.10)]">
          <div className="flex items-center gap-3 border-b border-[#EFE6D2] bg-[#FBF8F1] p-4">
            <Avatar name={name} src={avatarUrl} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#F0343C] to-[#CF1018] text-sm font-bold text-white" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-charcoal-900">{name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge tone="brand">{roleLabel(role)}</Badge>
                {st ? <Badge tone={st.tone}>{st.label}</Badge> : null}
              </div>
            </div>
          </div>

          <div className="space-y-0.5 p-2">
            <Link href={home} role="menuitem" onClick={close} className={ITEM}>
              <LuLayoutDashboard className="h-5 w-5 text-charcoal-500" aria-hidden />
              Portal
            </Link>
            {!staff ? (
              <Link href="/trips" role="menuitem" onClick={close} className={ITEM}>
                <LuTicket className="h-5 w-5 text-charcoal-500" aria-hidden />
                My trips
              </Link>
            ) : null}
            <Link href={settings} role="menuitem" onClick={close} className={ITEM}>
              <LuSettings className="h-5 w-5 text-charcoal-500" aria-hidden />
              Profile settings
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                setPhotoOpen(true);
              }}
              className={`${ITEM} w-full text-left`}
            >
              <LuCamera className="h-5 w-5 text-charcoal-500" aria-hidden />
              {avatarUrl ? "Change photo" : "Add photo"}
            </button>
            <form action={logout}>
              <button type="submit" role="menuitem" className={`${ITEM} w-full text-left`}>
                <LuLogOut className="h-5 w-5 text-charcoal-500" aria-hidden />
                Log out
              </button>
            </form>
          </div>
        </div>
      ) : null}
      <AvatarUploader open={photoOpen} onClose={() => setPhotoOpen(false)} name={name} currentUrl={avatarUrl} />
    </div>
  );
}
