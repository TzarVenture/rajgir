import type { BadgeTone } from "@/components/ui";
import type { ApiRosterState, ApiVolunteerShift, ApiVolunteerShiftStatus } from "@/lib/api";

/** The volunteer roles. Stations, shifts and the field checklist use these exact names. */
export const VOLUNTEER_ROLES = ["Water Stations", "Course Marshals", "Baggage Drop", "Medal Distribution", "Information Desk"] as const;

export const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"] as const;
export const AVAILABILITY_SLOTS = ["Pre-Race Setup", "Race Day Morning", "Race Day Afternoon", "Post-Race Teardown"] as const;

export const SHIFT_STATUS: Record<ApiVolunteerShiftStatus, { label: string; tone: BadgeTone }> = {
  ASSIGNED: { label: "Waiting for confirmation", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  DECLINED: { label: "Declined", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  NO_SHOW: { label: "Not arrived", tone: "error" },
};

export const ROSTER_STATE: Record<ApiRosterState, { label: string; tone: BadgeTone }> = {
  ON_DUTY: { label: "On duty", tone: "success" },
  ON_BREAK: { label: "On break", tone: "info" },
  DONE: { label: "Checked out", tone: "neutral" },
  LATE: { label: "Late - not checked in", tone: "error" },
  NO_SHOW: { label: "No-show", tone: "error" },
  UNCONFIRMED: { label: "Not confirmed", tone: "warning" },
  NOT_STARTED: { label: "Expected", tone: "brand" },
};

export const VOLUNTEER_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: "Waiting for review", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "error" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const TOPIC_LABEL: Record<string, string> = {
  GENERAL: "General",
  SHIFT: "Shift",
  ANNOUNCEMENT: "Announcement",
  INCIDENT: "Incident",
  APPLICATION: "Application",
  ATTENDANCE: "Attendance",
};

const IST = "Asia/Kolkata";

/** "21 Nov 2027, 5:00 am" in India time. */
export function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: IST });
}

/** "Sun 21 Nov, 05:00 - 11:00" in India time. */
export function shiftWhen(s: { startsAt: string; endsAt: string }): string {
  const d = new Date(s.startsAt);
  const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
  const t = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: IST });
  return `${day}, ${t(s.startsAt)} - ${t(s.endsAt)}`;
}

export const raceOf = (s: Pick<ApiVolunteerShift, "raceCategory">) => (s.raceCategory ? s.raceCategory.title : "All races");

/** ISO instant -> "2027-11-21T05:00" for a datetime-local input, in India time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

/** "2027-11-21T05:00" typed in India time -> ISO instant with the +05:30 offset. */
export function fromLocalInput(value: string): string {
  return value ? `${value}:00+05:30` : "";
}

/** Today in India time as YYYY-MM-DD. */
export function todayIst(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(now);
}

export const hours = (fromIso: string, toIso: string | null) =>
  ((new Date(toIso ?? Date.now()).getTime() - new Date(fromIso).getTime()) / 3_600_000).toFixed(1);
