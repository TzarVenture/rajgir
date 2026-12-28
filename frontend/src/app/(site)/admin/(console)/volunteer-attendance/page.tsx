import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { AdminAttendanceRegister } from "@/components/volunteerOps/AdminAttendanceRegister";
import { AdminAttendanceRequests } from "@/components/volunteerOps/AdminAttendanceRequests";
import { AdminVolunteerCalendarPanel } from "@/components/volunteerOps/AdminVolunteerCalendarPanel";
import { AdminVolunteerTabs } from "@/components/volunteerOps/AdminVolunteerTabs";
import { BadgeScanner } from "@/components/volunteerOps/BadgeScanner";
import { Notice, cn } from "@/components/ui";
import { api, type ApiAttendanceFilter, type ApiAttendanceQuery } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Volunteer Attendance | Admin | Rajgir Marathon",
};

type Search = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTERS: ApiAttendanceFilter[] = ["all", "present", "late", "absent", "no_checkout", "on_duty", "upcoming"];

/**
 * Volunteer attendance in one place, with everything in the address (no nested pages):
 *   (default)          the register for a day or range: every shift with present / late / absent, hours, exports
 *   ?volunteer=<id>    one volunteer's month as a calendar
 *   ?tab=requests      volunteers' requests to fix a missed check-in or check-out
 */
export default async function VolunteerAttendancePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("/admin/volunteer-attendance");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const sp = await searchParams;

  const tab = one(sp.tab) === "requests" ? "requests" : "register";
  const volunteerId = one(sp.volunteer);
  const month = one(sp.month);

  const status = one(sp.status) as ApiAttendanceFilter | undefined;
  const filter: ApiAttendanceQuery = {
    from: DAY.test(one(sp.from) ?? "") ? one(sp.from) : undefined,
    to: DAY.test(one(sp.to) ?? "") ? one(sp.to) : undefined,
    stationId: UUID.test(one(sp.stationId) ?? "") ? one(sp.stationId) : undefined,
    status: status && FILTERS.includes(status) ? status : "all",
    q: one(sp.q)?.slice(0, 80),
    view: one(sp.view) === "volunteers" ? "volunteers" : "records",
    page: Math.max(1, Number(one(sp.page)) || 1),
  };

  const requestStatus = (one(sp.status) ?? "PENDING").toUpperCase();
  const reqStatus = ["PENDING", "APPROVED", "REJECTED", "ALL"].includes(requestStatus) ? requestStatus : "PENDING";

  const showCalendar = Boolean(volunteerId && UUID.test(volunteerId));
  const [registerRes, requestsRes, pendingRes, calendarRes] = await Promise.all([
    tab === "register" && !showCalendar ? api.admin.volunteerAttendance(filter, ctx) : null,
    tab === "requests" ? api.admin.volunteerAttendanceRequests(reqStatus === "ALL" ? undefined : reqStatus, ctx) : null,
    tab === "requests" || showCalendar ? api.admin.volunteerAttendanceRequests("PENDING", ctx) : null,
    showCalendar ? api.admin.volunteerAttendanceCalendar(volunteerId!, month && MONTH.test(month) ? month : undefined, ctx) : null,
  ]);

  const pending = registerRes?.success && registerRes.data ? registerRes.data.pendingRequests : pendingRes?.success && pendingRes.data ? pendingRes.data.length : null;
  const sub = (active: boolean) =>
    cn(
      "inline-flex items-center gap-2 rounded-btn px-3 py-1.5 text-sm font-semibold transition",
      active ? "bg-charcoal-900 text-white" : "text-charcoal-700 hover:bg-charcoal-100",
    );

  return (
    <div className="space-y-5">
      <DashboardHeading title="Volunteers" subtitle="Attendance for every volunteer: who came, who was late or absent, hours worked, and fixes." />
      <AdminVolunteerTabs active="attendance" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Attendance views" className="inline-flex flex-wrap gap-1 rounded-card border border-charcoal-200 bg-white p-1">
          <Link href="/admin/volunteer-attendance" aria-current={tab === "register" && !showCalendar ? "page" : undefined} className={sub(tab === "register" && !showCalendar)}>
            Register
          </Link>
          <Link href="/admin/volunteer-attendance?tab=requests" aria-current={tab === "requests" ? "page" : undefined} className={sub(tab === "requests")}>
            Correction requests
            {pending ? <span className="rounded-full bg-brand-red px-1.5 text-xs text-white">{pending}</span> : null}
          </Link>
        </nav>
        <BadgeScanner />
      </div>

      {showCalendar ? (
        calendarRes?.success && calendarRes.data ? (
          <AdminVolunteerCalendarPanel data={calendarRes.data} backHref="/admin/volunteer-attendance" />
        ) : (
          <Notice tone="error" title="This volunteer's attendance could not be loaded">
            {calendarRes?.error ?? "Please go back and try again."}{" "}
            <Link href="/admin/volunteer-attendance" className="font-semibold underline">
              Back to the register
            </Link>
          </Notice>
        )
      ) : tab === "requests" ? (
        requestsRes?.success && requestsRes.data ? (
          <AdminAttendanceRequests requests={requestsRes.data} status={reqStatus} />
        ) : (
          <Notice tone="error" title="Requests could not be loaded">
            {requestsRes?.error ?? "Please refresh the page in a moment."}
          </Notice>
        )
      ) : registerRes?.success && registerRes.data ? (
        <AdminAttendanceRegister data={registerRes.data} filter={{ ...filter, from: registerRes.data.from, to: registerRes.data.to }} />
      ) : (
        <Notice tone="error" title="The register could not be loaded">
          {registerRes?.error ?? "Please refresh the page in a moment."}{" "}
          <Link href="/admin/volunteer-attendance" className="font-semibold underline">
            Reset filters
          </Link>
        </Notice>
      )}
    </div>
  );
}
