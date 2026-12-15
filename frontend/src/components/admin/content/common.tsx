"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/ui";

const SECTIONS = [
  { href: "/admin/results", label: "Results" },
  { href: "/admin/media", label: "Photos & videos" },
  { href: "/admin/press-releases", label: "Press releases" },
  { href: "/admin/press-kit", label: "Press kit" },
] as const;

/** Heading plus the four publishing areas, so staff can move between them. */
export function ContentHeader({ current, title, description, action }: { current: (typeof SECTIONS)[number]["href"]; title: string; description: ReactNode; action?: ReactNode }) {
  return (
    <header className="space-y-4 border-b border-charcoal-200 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-charcoal-600">{description}</p>
        </div>
        {action}
      </div>
      <nav aria-label="Website publishing" className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            aria-current={s.href === current ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${s.href === current ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`}
          >
            {s.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

const STATUS: Record<string, { tone: BadgeTone; label: string }> = {
  DRAFT: { tone: "warning", label: "Draft" },
  PUBLISHED: { tone: "success", label: "Live" },
  HIDDEN: { tone: "neutral", label: "Hidden" },
  SCHEDULED: { tone: "info", label: "Scheduled" },
};

/** The time when the component first rendered (stable across re-renders). */
export function useNow(): number {
  const [now] = useState(() => Date.now());
  return now;
}

/** Draft / Live / Hidden, or Scheduled when published with a future time. */
export function ContentStatusBadge({ status, publishedAt }: { status: string; publishedAt?: string | null }) {
  const now = useNow();
  const scheduled = status === "PUBLISHED" && publishedAt && new Date(publishedAt).getTime() > now;
  const s = STATUS[scheduled ? "SCHEDULED" : status] ?? { tone: "neutral" as const, label: status };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const SECTION_LABEL: Record<string, string> = { EVENT: "Media page", RACE_DAY: "Results page", PRESS_KIT: "Press kit" };

/** Small file picker styled like the rest of the console. */
export const fileInputClass =
  "block w-full text-sm text-charcoal-700 file:mr-3 file:rounded-btn file:border file:border-charcoal-300 file:bg-white file:px-4 file:py-2 file:text-sm file:font-semibold file:text-charcoal-800 hover:file:bg-charcoal-50";

/** Upload progress bar (0..1). */
export function UploadProgress({ label, fraction }: { label: string; fraction: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="space-y-1" role="status">
      <div className="flex justify-between text-xs font-semibold text-charcoal-600">
        <span>{label}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-charcoal-100">
        <div className="h-full rounded-full bg-brand-red transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
