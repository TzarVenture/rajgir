"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCalendarDays, LuDownload, LuPhone, LuSearch } from "react-icons/lu";
import { exportVolunteerAttendanceAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Notice, Select, StatCard, TextInput, cn } from "@/components/ui";
import type { ApiAttendanceFilter, ApiAttendanceQuery, ApiAttendanceRegister } from "@/lib/api";
import {
  ATTENDANCE_FILTERS,
  ATTENDANCE_STATE,
  addDays,
  attendanceRowsCsv,
  dayLabel,
  downloadCsv,
  istTime,
  istToday,
  toCsv,
} from "@/lib/volunteerAttendance";
import { AttendanceRowActions } from "./AttendanceRowActions";
import { AutoRefresh } from "./AutoRefresh";

const BASE = "/admin/volunteer-attendance";

/** A register link with some filters changed (page goes back to 1 unless given). */
export function registerHref(f: ApiAttendanceQuery, patch: Partial<ApiAttendanceQuery> = {}) {
  const next = { ...f, page: undefined, ...patch };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined || v === "" || v === null) continue;
    if (k === "status" && v === "all") continue;
    if (k === "view" && v === "records") continue;
    if (k === "page" && Number(v) <= 1) continue;
    qs.set(k, String(v));
  }
  return `${BASE}${qs.size ? `?${qs}` : ""}`;
}

const chip = (active: boolean) =>
  cn(
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
    active ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400",
  );

/**
 * The attendance register for any day or range: numbers at the top, quick date ranges, status tabs with counts,
 * search, one page of 50 lines at a time (records or one line per volunteer), CSV exports of everything that matches,
 * and actions on each line. Filters live in the address, so a view can be bookmarked or shared and Back works.
 */
export function AdminAttendanceRegister({ data, filter }: { data: ApiAttendanceRegister; filter: ApiAttendanceQuery }) {
  const router = useRouter();
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [exporting, setExporting] = useState<"records" | "volunteers" | null>(null);
  const today = istToday();
  const s = data.summary;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const first = data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = Math.min(data.total, data.page * data.pageSize);
  const includesToday = data.from <= today && today <= data.to;
  const range = data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} – ${dayLabel(data.to)}`;
  const counts: Partial<Record<ApiAttendanceFilter, number>> = {
    present: s.present,
    late: s.late,
    absent: s.absent,
    no_checkout: s.noCheckout + s.autoCheckedOut,
    on_duty: s.onDuty,
    upcoming: s.upcoming,
  };
  const presets: { label: string; from: string; to: string }[] = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: addDays(today, -1), to: addDays(today, -1) },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
  ];

  const done = (ok: boolean, text: string) => {
    setFlash({ tone: ok ? "success" : "error", text });
    if (ok) router.refresh();
  };

  async function exportCsv(view: "records" | "volunteers") {
    setExporting(view);
    setFlash(null);
    const res = await exportVolunteerAttendanceAction({ ...filter, view, page: undefined });
    setExporting(null);
    if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Could not prepare the export." });
    const name = `volunteer-attendance-${view === "volunteers" ? "hours-" : ""}${data.from}${data.to !== data.from ? `-to-${data.to}` : ""}.csv`;
    const csv =
      view === "volunteers"
        ? toCsv(
            ["Volunteer", "Phone", "Email", "Role", "Shifts", "Present", "Late", "Absent", "No check-out", "Hours", "Last check-in"],
            res.data.volunteers.map((v) => [
              v.volunteer.fullName,
              v.volunteer.phone,
              v.volunteer.email,
              v.volunteer.role,
              v.shifts,
              v.present,
              v.late,
              v.absent,
              v.noCheckout,
              v.hours,
              v.lastCheckInAt ? new Date(v.lastCheckInAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
            ]),
          )
        : attendanceRowsCsv(res.data.rows);
    downloadCsv(name, csv);
    setFlash({ tone: "success", text: `Downloaded ${view === "volunteers" ? res.data.volunteers.length : res.data.rows.length} line(s)${res.data.truncated ? " (the first 20,000; narrow the dates for the rest)" : ""}.` });
  }

  return (
    <div className="space-y-5">
      {/* Dates, station and search. A plain form, so the address always holds the current view. */}
      <div className="space-y-3 rounded-card border border-charcoal-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <LuCalendarDays className="h-4 w-4 text-charcoal-500" aria-hidden />
          {presets.map((p) => (
            <Link key={p.label} href={registerHref(filter, { from: p.from, to: p.to })} className={chip(data.from === p.from && data.to === p.to)}>
              {p.label}
            </Link>
          ))}
          {includesToday ? <span className="ml-auto"><AutoRefresh seconds={60} /></span> : null}
        </div>
        <form action={BASE} method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          {filter.status && filter.status !== "all" ? <input type="hidden" name="status" value={filter.status} /> : null}
          {filter.view === "volunteers" ? <input type="hidden" name="view" value="volunteers" /> : null}
          <Field htmlFor="att-from" label="From">
            <TextInput id="att-from" name="from" type="date" defaultValue={data.from} />
          </Field>
          <Field htmlFor="att-to" label="To" hint="Up to 92 days at once.">
            <TextInput id="att-to" name="to" type="date" defaultValue={data.to} />
          </Field>
          <Field htmlFor="att-station" label="Station">
            <Select id="att-station" name="stationId" defaultValue={filter.stationId ?? ""}>
              <option value="">All stations</option>
              {data.stations.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="att-q" label="Search">
            <TextInput id="att-q" name="q" defaultValue={filter.q ?? ""} maxLength={80} placeholder="Name, phone or email" />
          </Field>
          <Button type="submit" icon={LuSearch} className="self-end">
            Show
          </Button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        <StatCard label="Volunteers" value={s.volunteers} />
        <StatCard label="Shifts" value={s.scheduled} />
        <StatCard label="Present" value={s.present} />
        <StatCard label="Late" value={s.late} />
        <StatCard label="Absent" value={s.absent} />
        <StatCard label="On duty now" value={s.onDuty} />
        <StatCard label="No check-out" value={s.noCheckout + s.autoCheckedOut} hint={s.autoCheckedOut ? `${s.autoCheckedOut} closed at shift end` : undefined} />
        <StatCard label="Hours" value={s.hours} />
      </div>

      {data.pendingRequests ? (
        <Notice tone="info" title={`${data.pendingRequests} correction request(s) waiting`}>
          Volunteers asked to fix a missed check-in or a forgotten check-out.{" "}
          <Link href={`${BASE}?tab=requests`} className="font-semibold underline">
            Review them
          </Link>
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Attendance status" className="flex flex-wrap gap-2">
          {ATTENDANCE_FILTERS.map((f) => (
            <Link key={f.value} href={registerHref(filter, { status: f.value })} aria-current={(filter.status ?? "all") === f.value ? "page" : undefined} className={chip((filter.status ?? "all") === f.value)}>
              {f.label}
              {counts[f.value] !== undefined && f.value !== "all" ? <span className="opacity-80">{counts[f.value]}</span> : null}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-btn border border-charcoal-200 bg-white p-0.5" role="group" aria-label="Show as">
            <Link href={registerHref(filter, { view: "records" })} aria-current={filter.view !== "volunteers" ? "page" : undefined} className={cn("rounded-[6px] px-3 py-1.5 text-xs font-semibold", filter.view !== "volunteers" ? "bg-charcoal-900 text-white" : "text-charcoal-700")}>
              Each shift
            </Link>
            <Link href={registerHref(filter, { view: "volunteers" })} aria-current={filter.view === "volunteers" ? "page" : undefined} className={cn("rounded-[6px] px-3 py-1.5 text-xs font-semibold", filter.view === "volunteers" ? "bg-charcoal-900 text-white" : "text-charcoal-700")}>
              Per volunteer
            </Link>
          </div>
          <Button type="button" size="sm" variant="secondary" icon={LuDownload} loading={exporting === "records"} disabled={Boolean(exporting)} onClick={() => exportCsv("records")}>
            Export shifts CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" icon={LuDownload} loading={exporting === "volunteers"} disabled={Boolean(exporting)} onClick={() => exportCsv("volunteers")}>
            Export hours CSV
          </Button>
        </div>
      </div>

      <p className="text-sm text-charcoal-600">
        {range}: showing <strong className="text-charcoal-900">{first}–{last}</strong> of <strong className="text-charcoal-900">{data.total}</strong>{" "}
        {data.view === "volunteers" ? "volunteers" : "lines"}
        {filter.q ? ` matching “${filter.q}”` : ""}.
        {filter.q || filter.stationId || (filter.status && filter.status !== "all") ? (
          <>
            {" "}
            <Link href={registerHref({ from: data.from, to: data.to, view: filter.view })} className="font-semibold text-brand-red hover:underline">
              Clear filters
            </Link>
          </>
        ) : null}
      </p>

      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      {data.view === "volunteers" ? (
        <div className="overflow-x-auto rounded-xl border border-charcoal-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="sr-only">Attendance per volunteer</caption>
            <thead className="sticky top-0 bg-surface-soft text-left text-xs uppercase tracking-wide text-charcoal-500">
              <tr>
                {["Volunteer", "Shifts", "Present", "Late", "Absent", "No check-out", "Hours", "Last check-in", ""].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {data.volunteers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-charcoal-600">
                    No volunteers match.
                  </td>
                </tr>
              ) : (
                data.volunteers.map((v) => (
                  <tr key={v.volunteer.id} className="hover:bg-surface-soft/60">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-charcoal-900">{v.volunteer.fullName}</p>
                      <p className="text-xs text-charcoal-500">{v.volunteer.phone ?? v.volunteer.email}</p>
                    </td>
                    <td className="px-3 py-2">{v.shifts}</td>
                    <td className="px-3 py-2">{v.present}</td>
                    <td className="px-3 py-2">{v.late || "-"}</td>
                    <td className="px-3 py-2">{v.absent ? <Badge tone="error">{v.absent}</Badge> : "-"}</td>
                    <td className="px-3 py-2">{v.noCheckout ? <Badge tone="warning">{v.noCheckout}</Badge> : "-"}</td>
                    <td className="px-3 py-2 font-semibold">{v.hours}</td>
                    <td className="px-3 py-2 text-xs text-charcoal-600">{v.lastCheckInAt ? `${new Date(v.lastCheckInAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} ${istTime(v.lastCheckInAt)}` : "-"}</td>
                    <td className="px-3 py-2 text-right">
                      <Link href={`${BASE}?volunteer=${v.volunteer.id}&month=${data.from.slice(0, 7)}`} className="text-xs font-semibold text-brand-red hover:underline">
                        Calendar
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-charcoal-200 bg-white">
          <table className="w-full min-w-[1040px] text-sm">
            <caption className="sr-only">Attendance, one line per shift</caption>
            <thead className="sticky top-0 bg-surface-soft text-left text-xs uppercase tracking-wide text-charcoal-500">
              <tr>
                {["Volunteer", "Station", "Shift", "In", "Out", "Hours", "Status", ""].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {data.rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-charcoal-600">
                    Nothing matches. Try another date range or clear the filters.
                  </td>
                </tr>
              ) : (
                data.rows.map((r, i) => {
                  const st = ATTENDANCE_STATE[r.state];
                  const newDay = i === 0 || data.rows[i - 1].day !== r.day;
                  return (
                    <FragmentRow key={r.key} day={newDay && data.from !== data.to ? dayLabel(r.day) : null}>
                      <tr className="align-top hover:bg-surface-soft/60">
                        <td className="px-3 py-2">
                          <Link href={`${BASE}?volunteer=${r.volunteer.id}&month=${r.day.slice(0, 7)}`} className="font-semibold text-charcoal-900 hover:text-brand-red">
                            {r.volunteer.fullName}
                          </Link>
                          {r.volunteer.phone ? (
                            <a href={`tel:${r.volunteer.phone}`} className="mt-0.5 flex items-center gap-1 text-xs text-brand-red">
                              <LuPhone className="h-3 w-3" aria-hidden /> {r.volunteer.phone}
                            </a>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          {r.station}
                          {r.stationDeleted ? <span className="block text-xs text-charcoal-500">Station removed</span> : null}
                          {r.role ? <span className="block text-xs text-charcoal-500">{r.role}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-charcoal-700">{r.kind === "SHIFT" ? `${istTime(r.startsAt)} – ${istTime(r.endsAt)}` : "No shift"}</td>
                        <td className="whitespace-nowrap px-3 py-2">{r.checkInAt ? istTime(r.checkInAt) : "-"}</td>
                        <td className="whitespace-nowrap px-3 py-2">{r.checkOutAt ? istTime(r.checkOutAt) : r.checkInAt ? <span className="text-xs text-charcoal-500">not yet</span> : "-"}</td>
                        <td className="px-3 py-2 font-semibold">{r.hours || "-"}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            <Badge tone={st.tone}>{st.label}</Badge>
                            {r.late ? <Badge tone="warning">Late</Badge> : null}
                            {r.autoCheckedOut ? <Badge tone="neutral">Auto out</Badge> : null}
                            {r.method === "MANUAL" ? <Badge tone="neutral">Desk</Badge> : null}
                            {r.pendingRequest ? (
                              <Link href={`${BASE}?tab=requests`}>
                                <Badge tone="info">Request</Badge>
                              </Link>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <AttendanceRowActions row={r} onDone={done} compact />
                        </td>
                      </tr>
                    </FragmentRow>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {data.page > 1 ? (
            <Link href={registerHref(filter, { page: data.page - 1 })} className="font-semibold text-brand-red hover:underline">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-charcoal-600">
            Page {data.page} of {pages}
          </span>
          {data.page < pages ? (
            <Link href={registerHref(filter, { page: data.page + 1 })} className="font-semibold text-brand-red hover:underline">
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}

/** Puts a day heading row above the first line of each day when a range is shown. */
function FragmentRow({ day, children }: { day: string | null; children: React.ReactNode }) {
  return (
    <>
      {day ? (
        <tr className="bg-charcoal-50">
          <th colSpan={8} scope="rowgroup" className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide text-charcoal-600">
            {day}
          </th>
        </tr>
      ) : null}
      {children}
    </>
  );
}
