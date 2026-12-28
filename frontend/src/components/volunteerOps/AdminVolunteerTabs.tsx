"use client";

import Link from "next/link";
import { LuCalendarCheck, LuClipboardCheck, LuListChecks, LuMapPin, LuUsers } from "react-icons/lu";

type TabKey = "people" | "stations" | "tasks" | "roster" | "attendance";

const TABS: Array<{ key: TabKey; href: string; label: string; icon: typeof LuUsers }> = [
  { key: "people", href: "/admin/volunteers", label: "People & Applications", icon: LuUsers },
  { key: "stations", href: "/admin/volunteer-stations", label: "Setup & Stations", icon: LuMapPin },
  { key: "tasks", href: "/admin/volunteer-tasks", label: "Tasks", icon: LuListChecks },
  { key: "roster", href: "/admin/volunteer-roster", label: "Race-day Roster", icon: LuClipboardCheck },
  { key: "attendance", href: "/admin/volunteer-attendance", label: "Attendance", icon: LuCalendarCheck },
];

/** Unified flat tab navigation across all Volunteer admin sections. */
export function AdminVolunteerTabs({ active }: { active: TabKey }) {
  return (
    <nav aria-label="Volunteer management sections" className="flex flex-wrap items-center gap-1 border-b border-charcoal-200">
      {TABS.map((t) => {
        const isActive = t.key === active;
        const Icon = t.icon;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
              isActive
                ? "border-brand-red text-brand-red-dark"
                : "border-transparent text-charcoal-600 hover:border-charcoal-300 hover:text-charcoal-900"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
