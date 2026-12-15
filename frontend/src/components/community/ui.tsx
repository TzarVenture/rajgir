"use client";

import { useEffect, useId, useRef } from "react";
import { LuX } from "react-icons/lu";
import { Avatar as ProfileAvatar } from "@/components/profile/Avatar";
import type { ApiCommunityRole, ApiCommunityVisibility } from "@/lib/api";

/** Shared look for the community pages: inputs, buttons, chips, dialogs. Mobile-first; widens at sm / md / lg. */

export const field =
  "h-11 w-full rounded-lg border border-[var(--rd-line)] bg-white px-3 text-[15px] text-[var(--rd-ink)] outline-none focus:outline-none placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15 disabled:cursor-not-allowed disabled:bg-[var(--rd-soft)] sm:h-10 sm:text-[14px] [&::-webkit-search-cancel-button]:hidden";
export const textarea =
  "w-full resize-y rounded-lg border border-[var(--rd-line)] bg-white px-3 py-2 text-[15px] leading-6 text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15 disabled:cursor-not-allowed disabled:bg-[var(--rd-soft)] sm:text-[14px]";
const btn =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-[14px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";
export const primary = `${btn} bg-[var(--rd-accent)] text-white hover:bg-[var(--rd-accent-dark)]`;
export const secondary = `${btn} border border-[var(--rd-line)] bg-white text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]`;
export const danger = `${btn} bg-[#B4141A] text-white hover:bg-[#8F1015]`;
export const dangerOutline = `${btn} border border-[#F3C5C7] bg-white text-[#B4141A] hover:bg-[#FDECEC]`;

export const VISIBILITY_OPTIONS: Array<{ value: ApiCommunityVisibility; label: string; help: string }> = [
  { value: "PUBLIC", label: "Public", help: "Listed in Discover communities. Anyone signed in can ask to join; you or an admin approve each request." },
  { value: "PRIVATE", label: "Private (organization only)", help: "Hidden from Discover for non-members and takes no join requests. Only you add your own registered runners (at least one)." },
];

export const POSTING_OPTIONS: Array<{ value: boolean; label: string; help: string }> = [
  { value: false, label: "All members", help: "Everyone in the community can send messages in the group chat." },
  { value: true, label: "Only admins", help: "Announcements mode: members read the chat; only you and your admins send messages." },
];

export function roleLabel(role: ApiCommunityRole | null): string {
  return role === "OWNER" ? "Owner" : role === "ADMIN" ? "Admin" : "Member";
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function Chip({ tone, children }: { tone: "ink" | "warn" | "bad" | "good" | "accent"; children: React.ReactNode }) {
  const cls = {
    ink: "bg-[var(--rd-soft)] text-[var(--rd-ink)]",
    warn: "bg-[#FFF7E0] text-[#7A5B00]",
    bad: "bg-[#FDECEC] text-[#B4141A]",
    good: "bg-[#ECFDF3] text-[#05603A]",
    accent: "bg-[var(--rd-accent)]/10 text-[var(--rd-accent-dark)]",
  }[tone];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-5 ${cls}`}>{children}</span>;
}

export function Alert({ tone, children, role }: { tone: "bad" | "warn" | "good" | "info"; children: React.ReactNode; role?: "alert" | "status" }) {
  const cls = {
    bad: "bg-[#FDECEC] text-[#B4141A]",
    warn: "bg-[#FFF7E0] text-[#7A5B00]",
    good: "bg-[#ECFDF3] text-[#05603A]",
    info: "bg-[var(--rd-soft)] text-[var(--rd-text)]",
  }[tone];
  return (
    <p role={role ?? (tone === "bad" ? "alert" : "status")} className={`rounded-lg px-3 py-2 text-[13px] leading-5 ${cls}`}>
      {children}
    </p>
  );
}

const AVATAR_TONES = ["#E8F0FE:#1A56DB", "#ECFDF3:#05603A", "#FFF4E5:#B54708", "#F4EBFF:#6941C6", "#FDECEC:#B4141A", "#E6F7F7:#0E7070"];

/**
 * Initials on a colour picked from the id, so each community or person keeps the same look everywhere.
 * With `src` (a person's profile photo) the photo is shown instead, falling back to the same initials if it fails.
 */
export function Avatar({ id, name, size = "md", src }: { id: string; name: string; size?: "sm" | "md" | "lg"; src?: string | null }) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const [bg, fg] = AVATAR_TONES[hash % AVATAR_TONES.length].split(":");
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  const dims = { sm: "h-9 w-9 text-[13px]", md: "h-12 w-12 text-[16px]", lg: "h-16 w-16 text-[22px] sm:h-20 sm:w-20 sm:text-[26px]" }[size];
  if (src)
    return (
      <ProfileAvatar
        name={name}
        src={src}
        fallback={initials}
        className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${dims}`}
        style={{ background: bg, color: fg }}
      />
    );
  return (
    <span aria-hidden className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${dims}`} style={{ background: bg, color: fg }}>
      {initials}
    </span>
  );
}

/** Seats used out of the limit, as a thin bar. */
export function SeatBar({ used, max }: { used: number; max: number }) {
  const pct = Math.min(Math.round((used / Math.max(max, 1)) * 100), 100);
  const tone = pct >= 100 ? "bg-[#B4141A]" : pct >= 90 ? "bg-[#D29B00]" : "bg-[var(--rd-accent)]";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--rd-line)]" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={used} aria-label={`${used} of ${max} members`}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Dialog: a bottom sheet on phones (thumb-reachable, scrolls inside), a centred card from sm up. Escape or a click
 * outside closes it; focus moves in on open and the page behind does not scroll.
 */
export function Modal({ title, subtitle, onClose, children, wide, footer }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:max-h-[85dvh] sm:rounded-xl ${wide ? "sm:max-w-xl" : "sm:max-w-md"}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--rd-line)] px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[16px] font-semibold text-[var(--rd-ink)]">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]">
            <LuX className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-col-reverse gap-2 border-t border-[var(--rd-line)] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">{footer}</div> : null}
      </div>
    </div>
  );
}

/** A labelled radio card list (visibility, who can send messages). */
export function ChoiceCards<T extends string | boolean>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled,
}: {
  legend: string;
  name: string;
  options: Array<{ value: T; label: string; help: string }>;
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-1 text-[13px] font-medium text-[var(--rd-text)]">{legend}</legend>
      <div className="grid gap-2 md:grid-cols-2">
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={String(o.value)}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition ${checked ? "border-[var(--rd-accent)] bg-[var(--rd-accent)]/5" : "border-[var(--rd-line)] hover:bg-[var(--rd-soft)]"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input type="radio" name={name} checked={checked} onChange={() => onChange(o.value)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--rd-accent)]" />
              <span className="min-w-0">
                <span className="block text-[14px] font-medium text-[var(--rd-ink)]">{o.label}</span>
                <span className="block text-[12px] leading-5 text-[var(--rd-mute)]">{o.help}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Label + control + optional hint and character count. */
export function Field({ label, hint, count, max, children, className }: { label: string; hint?: string; count?: number; max?: number; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block text-[13px] font-medium text-[var(--rd-text)] ${className ?? ""}`}>
      <span className="mb-1 flex items-baseline justify-between gap-2">
        <span>{label}</span>
        {count !== undefined && max ? <span className={`text-[12px] font-normal ${count > max ? "text-[#B4141A]" : "text-[var(--rd-mute)]"}`}>{count}/{max}</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[12px] font-normal text-[var(--rd-mute)]">{hint}</span> : null}
    </label>
  );
}
