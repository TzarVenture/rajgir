"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuArrowLeft, LuMail, LuPhone } from "react-icons/lu";
import { Badge, Notice, StatCard } from "@/components/ui";
import type { ApiAttendanceCalendar } from "@/lib/api";
import { REQUEST_KIND, istDate, istTime } from "@/lib/volunteerAttendance";
import { AttendanceCalendar } from "./AttendanceCalendar";
import { AttendanceRowActions } from "./AttendanceRowActions";

/** One volunteer's month: who they are, their numbers, the calendar with actions on each shift, and their requests. */
export function AdminVolunteerCalendarPanel({ data, backHref }: { data: ApiAttendanceCalendar; backHref: string }) {
  const router = useRouter();
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const v = data.volunteer;
  const s = data.summary;
  const done = (ok: boolean, text: string) => {
    setFlash({ tone: ok ? "success" : "error", text });
    if (ok) router.refresh();
  };

  return (
    <div className="space-y-5">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-red hover:underline">
        <LuArrowLeft className="h-4 w-4" aria-hidden /> Back to the register
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3 rounded-card border border-charcoal-200 bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-charcoal-900">{v.fullName}</h2>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-charcoal-600">
            {v.phone ? (
              <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1 text-brand-red">
                <LuPhone className="h-3.5 w-3.5" aria-hidden /> {v.phone}
              </a>
            ) : null}
            {v.email ? (
              <span className="inline-flex items-center gap-1">
                <LuMail className="h-3.5 w-3.5" aria-hidden /> {v.email}
              </span>
            ) : null}
            {v.role ? <span>{v.role}</span> : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {v.status ? <Badge tone={v.status === "approved" ? "success" : "neutral"}>{v.status}</Badge> : null}
          <Link href={`/admin/volunteers/${v.id}`} className="text-sm font-semibold text-brand-red hover:underline">
            Profile
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Shifts" value={s.scheduled} />
        <StatCard label="Present" value={s.present} />
        <StatCard label="Late" value={s.late} />
        <StatCard label="Absent" value={s.absent} />
        <StatCard label="No check-out" value={s.noCheckout + s.autoCheckedOut} />
        <StatCard label="Hours this month" value={data.totalHours} />
      </div>

      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      <AttendanceCalendar
        data={data}
        basePath="/admin/volunteer-attendance"
        query={{ volunteer: v.id }}
        rowActions={(row) => <AttendanceRowActions row={row} onDone={done} />}
      />

      {data.requests.length ? (
        <section className="space-y-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-charcoal-600">Correction requests</h3>
          <ul className="divide-y divide-charcoal-100 rounded-card border border-charcoal-200 bg-white">
            {data.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-charcoal-900">
                    {REQUEST_KIND[r.kind] ?? r.kind} · {istDate(r.requestedCheckIn)} {istTime(r.requestedCheckIn)} – {istTime(r.requestedCheckOut)}
                  </p>
                  <p className="text-charcoal-600">{r.reason}</p>
                  {r.decisionNote ? <p className="text-xs text-charcoal-500">Reply: {r.decisionNote}</p> : null}
                </div>
                <Badge tone={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "error" : "info"}>
                  {r.status === "PENDING" ? "Waiting" : r.status === "APPROVED" ? "Approved" : "Rejected"}
                </Badge>
              </li>
            ))}
          </ul>
          {data.requests.some((r) => r.status === "PENDING") ? (
            <Link href="/admin/volunteer-attendance?tab=requests" className="text-sm font-semibold text-brand-red hover:underline">
              Review waiting requests
            </Link>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
