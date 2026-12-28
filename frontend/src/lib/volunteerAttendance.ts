import type { BadgeTone } from "@/components/ui/Badge";
import type { ApiAttendanceFilter, ApiAttendanceRow, ApiAttendanceState } from "@/lib/api";

/** How each attendance state reads in the register and the calendar. */
export const ATTENDANCE_STATE: Record<ApiAttendanceState, { label: string; tone: BadgeTone; dot: string }> = {
  UPCOMING: { label: "Upcoming", tone: "neutral", dot: "bg-charcoal-300" },
  NOT_ARRIVED: { label: "Not arrived", tone: "warning", dot: "bg-amber-500" },
  ON_DUTY: { label: "On duty", tone: "info", dot: "bg-sky-500" },
  NO_CHECKOUT: { label: "No check-out", tone: "warning", dot: "bg-orange-500" },
  COMPLETED: { label: "Present", tone: "success", dot: "bg-emerald-500" },
  MISSED: { label: "Absent", tone: "error", dot: "bg-red-500" },
};

export const ATTENDANCE_FILTERS: { value: ApiAttendanceFilter; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "present", label: "Present" },
  { value: "late", label: "Late" },
  { value: "absent", label: "Absent" },
  { value: "no_checkout", label: "No check-out" },
  { value: "on_duty", label: "On duty now" },
  { value: "upcoming", label: "Upcoming" },
];

export const REQUEST_KIND: Record<string, string> = {
  MISSED_CHECK_IN: "Missed check-in",
  MISSED_CHECK_OUT: "Forgot to check out",
  WRONG_TIME: "Wrong time",
};

const IST = "Asia/Kolkata";
const IST_MS = 330 * 60_000;

/** "05:30" (India time). */
export function istTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: IST });
}

/** "Sun, 21 Nov" (India time). */
export function istDate(iso: string | null | undefined, withYear = false): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: IST });
}

/** "Sun, 21 Nov 2027" for a "YYYY-MM-DD" day. */
export function dayLabel(day: string): string {
  return new Date(`${day}T06:30:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: IST });
}

/** Today as "YYYY-MM-DD" in India time. */
export function istToday(now = Date.now()): string {
  return new Date(now + IST_MS).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" shifted by whole days. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** "YYYY-MM" shifted by whole months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
  return new Date(`${month}-15T06:30:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: IST });
}

/** ISO instant -> the value a datetime-local box shows (India time, which is what staff and volunteers use). */
export function toIstInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(0, 16);
}

/** A datetime-local value typed in India time -> ISO instant. */
export function fromIstInput(value: string): string {
  if (!value) return "";
  const t = Date.parse(`${value}:00Z`);
  return Number.isNaN(t) ? "" : new Date(t - IST_MS).toISOString();
}

/** The weeks of a month as rows of 7 days (Monday first); days outside the month are null. */
export function monthGrid(month: string): (string | null)[][] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** One cell of a CSV file (quotes when needed; guards against spreadsheet formulas). */
function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The register rows as CSV lines: one per shift (or check-in without a shift). */
export function attendanceRowsCsv(rows: ApiAttendanceRow[]): string {
  return toCsv(
    ["Date", "Volunteer", "Phone", "Email", "Station", "Role", "Shift start", "Shift end", "Check-in", "Check-out", "Hours", "Status", "Late", "Auto check-out", "Method", "Recorded by", "Note"],
    rows.map((r) => [
      r.day,
      r.volunteer.fullName,
      r.volunteer.phone,
      r.volunteer.email,
      `${r.station}${r.stationDeleted ? " (deleted)" : ""}`,
      r.role,
      r.startsAt ? istTime(r.startsAt) : "",
      r.endsAt ? istTime(r.endsAt) : "",
      r.checkInAt ? istTime(r.checkInAt) : "",
      r.checkOutAt ? istTime(r.checkOutAt) : "",
      r.hours,
      ATTENDANCE_STATE[r.state].label,
      r.late ? "Yes" : "No",
      r.autoCheckedOut ? "Yes" : "No",
      r.method,
      [...new Set(r.attendance.map((a) => a.recordedBy).filter(Boolean))].join(" "),
      r.attendance.map((a) => a.note).filter(Boolean).join(" | "),
    ]),
  );
}
