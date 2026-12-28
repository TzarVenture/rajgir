"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Badge, cn } from "@/components/ui";
import type { ApiAttendanceCalendar, ApiAttendanceRow } from "@/lib/api";
import { ATTENDANCE_STATE, addMonths, dayLabel, istTime, monthGrid, monthLabel } from "@/lib/volunteerAttendance";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Link to another month of the same calendar, keeping the other query values. */
function monthHref(basePath: string, query: Record<string, string>, month: string) {
  const qs = new URLSearchParams({ ...query, month });
  return `${basePath}?${qs}`;
}

/** One shift (or check-in) of a day, with how it went. */
export function AttendanceRowCard({ row, actions }: { row: ApiAttendanceRow; actions?: ReactNode }) {
  const st = ATTENDANCE_STATE[row.state];
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-charcoal-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={st.tone}>{st.label}</Badge>
          {row.late ? <Badge tone="warning">Late</Badge> : null}
          {row.autoCheckedOut ? <Badge tone="neutral">Auto check-out</Badge> : null}
          {row.pendingRequest ? <Badge tone="info">Correction requested</Badge> : null}
          <span className="font-semibold text-charcoal-900">
            {row.station}
            {row.stationDeleted ? <span className="font-normal text-charcoal-500"> (station removed)</span> : null}
          </span>
        </div>
        <p className="text-xs text-charcoal-600">
          {row.kind === "SHIFT" ? `Shift ${istTime(row.startsAt)} – ${istTime(row.endsAt)}${row.role ? ` · ${row.role}` : ""}` : "Check-in without a shift"}
        </p>
        <p className="text-xs text-charcoal-600">
          {row.checkInAt ? (
            <>
              In <strong>{istTime(row.checkInAt)}</strong> · Out <strong>{row.checkOutAt ? istTime(row.checkOutAt) : "not yet"}</strong>
              {row.hours ? ` · ${row.hours} h` : ""}
              {row.method ? ` · ${row.method === "GPS" ? "Phone GPS" : row.method === "MANUAL" ? "Volunteer desk" : row.method}` : ""}
            </>
          ) : row.state === "UPCOMING" ? (
            "Not started yet"
          ) : (
            "No check-in"
          )}
        </p>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </li>
  );
}

/**
 * A month of shifts as a calendar: each day shows a coloured mark per shift (present, late, absent, on duty...);
 * choosing a day lists its shifts below with check-in and check-out times. Used by the volunteer (their own) and by
 * staff (any volunteer). `rowActions` adds buttons to each listed shift.
 */
export function AttendanceCalendar({
  data,
  basePath,
  query = {},
  rowActions,
  layout = "stacked",
  sideExtra,
}: {
  data: ApiAttendanceCalendar;
  basePath: string;
  query?: Record<string, string>;
  rowActions?: (row: ApiAttendanceRow) => ReactNode;
  /** "split" places the selected day details beside the calendar on desktop to avoid empty space. */
  layout?: "stacked" | "split";
  /** Optional extra content rendered in the side panel below the selected day details (split mode). */
  sideExtra?: ReactNode;
}) {
  const byDay = useMemo(() => {
    const map = new Map<string, ApiAttendanceRow[]>();
    for (const r of data.rows) map.set(r.day, [...(map.get(r.day) ?? []), r]);
    return map;
  }, [data.rows]);
  const inMonth = data.today.startsWith(data.month);
  const firstWithRows = [...byDay.keys()].sort()[0] ?? null;
  const [selected, setSelected] = useState<string | null>(inMonth && byDay.has(data.today) ? data.today : (firstWithRows ?? (inMonth ? data.today : null)));
  const dayRows = selected ? (byDay.get(selected) ?? []) : [];
  const weeks = monthGrid(data.month);

  const calendarSection = (
    <div className="min-w-0 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={monthHref(basePath, query, addMonths(data.month, -1))}
          scroll={false}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-btn border border-charcoal-200 bg-white transition hover:border-charcoal-400"
          aria-label="Previous month"
        >
          <LuChevronLeft aria-hidden />
        </Link>
        <div className="text-center">
          <h2 className="text-base font-bold text-charcoal-900 sm:text-lg">{monthLabel(data.month)}</h2>
          {!inMonth ? (
            <Link href={monthHref(basePath, query, data.today.slice(0, 7))} scroll={false} className="text-xs font-semibold text-brand-red hover:underline">
              Back to this month
            </Link>
          ) : null}
        </div>
        <Link
          href={monthHref(basePath, query, addMonths(data.month, 1))}
          scroll={false}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-btn border border-charcoal-200 bg-white transition hover:border-charcoal-400"
          aria-label="Next month"
        >
          <LuChevronRight aria-hidden />
        </Link>
      </div>

      <div className="overflow-hidden rounded-xl border border-charcoal-200 bg-white">
        <div className="grid grid-cols-7 border-b border-charcoal-200 bg-surface-soft text-center text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div role="grid" aria-label={`Shifts in ${monthLabel(data.month)}`}>
          {weeks.map((week, wi) => (
            <div key={wi} role="row" className="grid grid-cols-7 border-b border-charcoal-100 last:border-b-0">
              {week.map((day, di) => {
                if (!day) return <div key={di} role="gridcell" className="min-h-12 bg-charcoal-50/40 sm:min-h-14 lg:min-h-16" />;
                const rows = byDay.get(day) ?? [];
                const isToday = day === data.today;
                const isSelected = day === selected;
                return (
                  <button
                    key={day}
                    type="button"
                    role="gridcell"
                    aria-selected={isSelected}
                    aria-label={`${dayLabel(day)}: ${rows.length ? rows.map((r) => ATTENDANCE_STATE[r.state].label).join(", ") : "no shifts"}`}
                    onClick={() => setSelected(day)}
                    className={cn(
                      "flex min-h-12 flex-col items-start gap-1 border-r border-charcoal-100 p-1.5 text-left transition last:border-r-0 sm:min-h-14 sm:p-2 lg:min-h-16",
                      isSelected ? "bg-brand-red/[0.06] ring-1 ring-inset ring-brand-red" : "hover:bg-surface-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                        isToday ? "bg-brand-red text-white" : "text-charcoal-700",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {rows.length ? (
                      <span className="flex flex-wrap gap-1">
                        {rows.slice(0, 4).map((r) => (
                          <span key={r.key} className={cn("h-2 w-2 rounded-full", ATTENDANCE_STATE[r.state].dot)} aria-hidden />
                        ))}
                        {rows.length > 4 ? <span className="text-[10px] text-charcoal-500">+{rows.length - 4}</span> : null}
                      </span>
                    ) : null}
                    {rows.some((r) => r.late) ? <span className="hidden text-[10px] font-semibold text-amber-700 sm:block">Late</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-charcoal-600" aria-label="Legend">
        {(["COMPLETED", "ON_DUTY", "NO_CHECKOUT", "NOT_ARRIVED", "MISSED", "UPCOMING"] as const).map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-full", ATTENDANCE_STATE[k].dot)} aria-hidden /> {ATTENDANCE_STATE[k].label}
          </li>
        ))}
      </ul>
    </div>
  );

  const detailsSection = (
    <section aria-live="polite" className="min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-charcoal-900">{selected ? dayLabel(selected) : "Choose a day"}</h3>
        {selected ? <Badge tone="neutral">{dayRows.length} shift{dayRows.length === 1 ? "" : "s"}</Badge> : null}
      </div>
      {selected && dayRows.length === 0 ? (
        <p className="rounded-btn border border-dashed border-charcoal-200 bg-surface-soft px-3 py-5 text-center text-xs text-charcoal-500">
          No shifts scheduled on this day.
        </p>
      ) : null}
      {dayRows.length ? (
        <ul className="space-y-2">
          {dayRows.map((r) => (
            <AttendanceRowCard key={r.key} row={r} actions={rowActions?.(r)} />
          ))}
        </ul>
      ) : null}
    </section>
  );

  if (layout === "split") {
    return (
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 rounded-card border border-charcoal-200 bg-white p-4 sm:p-5">
          {calendarSection}
        </div>
        <div className="min-w-0 space-y-4">
          <div className="rounded-card border border-charcoal-200 bg-white p-4 sm:p-5">
            {detailsSection}
          </div>
          {sideExtra}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {calendarSection}
      {detailsSection}
    </div>
  );
}
