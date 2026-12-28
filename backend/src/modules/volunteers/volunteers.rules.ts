import { createHmac, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';

/** The volunteer roles. Stations, shifts and the field checklist all use these exact names. */
export const VOLUNTEER_ROLES = ['Water Stations', 'Course Marshals', 'Baggage Drop', 'Medal Distribution', 'Information Desk'] as const;

/** Application states. "withdrawn" = the volunteer left on their own. */
export const VOLUNTEER_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'] as const;

export const SHIFT_STATUS = {
  ASSIGNED: 'ASSIGNED',
  CONFIRMED: 'CONFIRMED',
  DECLINED: 'DECLINED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export const SHIFT_STATUSES = Object.values(SHIFT_STATUS);
/** Shifts that still hold a place at the station. */
export const LIVE_SHIFT_STATUSES: string[] = [SHIFT_STATUS.ASSIGNED, SHIFT_STATUS.CONFIRMED];

export const MESSAGE_TOPICS = ['GENERAL', 'SHIFT', 'ANNOUNCEMENT', 'INCIDENT', 'APPLICATION', 'ATTENDANCE'] as const;
export type VolunteerMessageTopic = (typeof MESSAGE_TOPICS)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const TASK_STATUSES = ['PENDING', 'DONE', 'CANCELLED'] as const;
export const DEFAULT_CHECKIN_RADIUS_M = 200;

/** A deployment/shift may span up to 31 days (allows full-day or week-long postings at the same station). */
export const MAX_SHIFT_HOURS = 24 * 31;
/** Check-in opens this long before a shift starts and closes right when the shift ends (grace check-ins stay open during the shift). */
export const CHECKIN_EARLY_MS = 2 * 60 * 60 * 1000;
export const CHECKIN_LATE_MS = 0;
/** Shift reminders go out this long before the start. */
export const SHIFT_REMINDER_MS = 24 * 60 * 60 * 1000;
export const VOLUNTEER_SWEEP_MS = 15 * 60 * 1000;
/** A check-in further than this from the station is shown to staff as "away from the station". */
export const OFF_SITE_METRES = 1000;
/** Announcements reach at most this many volunteers in one go. */
export const MAX_ANNOUNCE_RECIPIENTS = 5000;

export const VOLUNTEER_HREF = {
  home: '/dashboard/volunteer',
  shifts: '/dashboard/volunteer/shift',
  /** Assigned tasks are listed on the checklist page. */
  tasks: '/dashboard/volunteer/checklist',
  messages: '/dashboard/volunteer/messages',
  application: '/dashboard/volunteer/application',
  incidents: '/dashboard/volunteer/incidents',
};
export const ADMIN_VOLUNTEER_HREF = (id: string) => `/admin/volunteers/${id}`;
export const ADMIN_LIVE_RACE_HREF = '/admin/live-race';

/** Straight-line distance in metres between two points. */
export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** "Sat 20 Nov, 05:30 - 11:00" in India time. */
export function shiftWindow(startsAt: Date, endsAt: Date): string {
  const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(startsAt);
  const time = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${day}, ${time(startsAt)} - ${time(endsAt)}`;
}

type MessageDb = { volunteerMessage: { create: (args: { data: Prisma.VolunteerMessageUncheckedCreateInput }) => Promise<unknown> } };

/** Records a SYSTEM line in the volunteer's thread. Best effort: the change itself has already been saved. */
export async function logVolunteerEvent(
  db: MessageDb,
  volunteerId: string,
  body: string,
  topic: VolunteerMessageTopic = 'GENERAL',
  refId?: string | null,
  internal = false,
) {
  try {
    await db.volunteerMessage.create({
      data: { volunteerId, authorRole: 'SYSTEM', body: body.slice(0, 2000), topic, refId: refId ?? null, internal },
    });
  } catch {
    /* history is best effort */
  }
}

// ---------------------------------------------------------------------------------------------
// Attendance register
// ---------------------------------------------------------------------------------------------

/** A check-in this long after the shift start counts as late. */
export const LATE_GRACE_MS = 15 * 60 * 1000;
/** A check-in still open this long after its shift ended is closed at the shift end time (the volunteer is reminded first). */
export const AUTO_CHECKOUT_AFTER_MS = 2 * 60 * 60 * 1000;
/** A check-in with no shift still open after this long gets a reminder. */
export const UNSCHEDULED_REMINDER_MS = 12 * 60 * 60 * 1000;
/** The attendance register shows at most this many days at once. */
export const MAX_REGISTER_DAYS = 92;
export const REGISTER_PAGE_SIZE = 50;
/** Exports stop at this many rows. */
export const MAX_EXPORT_ROWS = 20000;
export const ATTENDANCE_REQUEST_KINDS = ['MISSED_CHECK_IN', 'MISSED_CHECK_OUT', 'WRONG_TIME'] as const;
export const REGISTER_FILTERS = ['all', 'present', 'late', 'absent', 'no_checkout', 'on_duty', 'upcoming'] as const;
export type RegisterFilter = (typeof REGISTER_FILTERS)[number];

const IST_OFFSET_MS = 330 * 60 * 1000;
/** "YYYY-MM-DD" of an instant in India time. */
export function istDay(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
/** The instant an India-time calendar day starts. */
export function istDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS);
}

/** Where a shift (or a check-in without one) stands at `now`. */
export type AttendanceState = 'UPCOMING' | 'NOT_ARRIVED' | 'ON_DUTY' | 'NO_CHECKOUT' | 'COMPLETED' | 'MISSED';

export function attendanceState(
  shift: { startsAt: Date; endsAt: Date } | null,
  records: Array<{ checkInAt: Date; checkOutAt: Date | null }>,
  now: Date,
): { state: AttendanceState; late: boolean } {
  const first = records.reduce<Date | null>((m, r) => (!m || r.checkInAt < m ? r.checkInAt : m), null);
  const late = Boolean(shift && first && first.getTime() > shift.startsAt.getTime() + LATE_GRACE_MS);
  if (records.length) {
    const open = records.some((r) => !r.checkOutAt);
    if (!open) return { state: 'COMPLETED', late };
    return { state: shift && now.getTime() > shift.endsAt.getTime() ? 'NO_CHECKOUT' : 'ON_DUTY', late };
  }
  if (!shift || now < shift.startsAt) return { state: 'UPCOMING', late: false };
  return { state: now <= shift.endsAt ? 'NOT_ARRIVED' : 'MISSED', late: false };
}

export function matchesFilter(row: { state: AttendanceState; late: boolean; autoCheckedOut: boolean }, filter: RegisterFilter): boolean {
  switch (filter) {
    case 'present':
      return row.state === 'ON_DUTY' || row.state === 'NO_CHECKOUT' || row.state === 'COMPLETED';
    case 'late':
      return row.late;
    case 'absent':
      return row.state === 'MISSED' || row.state === 'NOT_ARRIVED';
    case 'no_checkout':
      return row.state === 'NO_CHECKOUT' || row.autoCheckedOut;
    case 'on_duty':
      return row.state === 'ON_DUTY';
    case 'upcoming':
      return row.state === 'UPCOMING';
    default:
      return true;
  }
}

// ---------------------------------------------------------------------------------------------
// Signed badge QR
// ---------------------------------------------------------------------------------------------

const BADGE_PREFIX = 'RMV1';

/** The secret that signs badge QR codes: VOLUNTEER_BADGE_SECRET, else INTERNAL_API_SECRET (16+ characters). */
export function badgeSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const s = (env.VOLUNTEER_BADGE_SECRET || env.INTERNAL_API_SECRET || '').trim();
  return s.length >= 16 ? s : null;
}

function badgeSignature(volunteerId: string, secret: string): string {
  return createHmac('sha256', secret).update(`volunteer-badge:${volunteerId.toLowerCase()}`).digest('base64url').slice(0, 22);
}

/** What the badge QR holds: "RMV1.<volunteer id>.<signature>". Null when no secret is configured. */
export function badgeCode(volunteerId: string, secret = badgeSecret()): string | null {
  return secret ? `${BADGE_PREFIX}.${volunteerId.toLowerCase()}.${badgeSignature(volunteerId, secret)}` : null;
}

/** The volunteer id inside a genuine badge code, or null for a fake, old or damaged one. */
export function verifyBadgeCode(code: string, secret = badgeSecret()): string | null {
  if (!secret) return null;
  const parts = code.trim().split('.');
  if (parts.length !== 3 || parts[0] !== BADGE_PREFIX) return null;
  const [, id, sig] = parts;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const expected = Buffer.from(badgeSignature(id, secret));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id.toLowerCase() : null;
}
