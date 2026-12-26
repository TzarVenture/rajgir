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

/** A deployment/shift may span up to 31 days (allows full-day or week-long postings at the same station). */
export const MAX_SHIFT_HOURS = 24 * 31;
/** Check-in opens this long before a shift starts and closes this long after it ends. */
export const CHECKIN_EARLY_MS = 2 * 60 * 60 * 1000;
export const CHECKIN_LATE_MS = 60 * 60 * 1000;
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
