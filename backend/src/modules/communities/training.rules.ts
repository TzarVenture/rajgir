import { distanceMetres } from '../volunteers/volunteers.rules';

/** Unless a manager chooses otherwise, check-in opens this long before the start and closes at the end. */
export const DEFAULT_OPENS_BEFORE_MIN = 30;
/** The earliest a manager can open check-in. */
export const MAX_OPENS_BEFORE_MIN = 120;

/** A session's times, with its attendance time frame as minutes before the start and before the end. */
export interface Timed {
  startsAt: Date;
  endsAt: Date;
  opensBeforeMin?: number;
  closesBeforeEndMin?: number;
}

export const opensAt = (s: Timed): Date => new Date(s.startsAt.getTime() - (s.opensBeforeMin ?? DEFAULT_OPENS_BEFORE_MIN) * 60_000);
export const closesAt = (s: Timed): Date => new Date(s.endsAt.getTime() - (s.closesBeforeEndMin ?? 0) * 60_000);
/** A check-in later than this after the start counts as late. */
export const LATE_AFTER_MS = 15 * 60_000;
/**
 * How uncertain a position may be. Laptops and indoor phones often manage only 100 m or so, so the floor
 * allows that; a ground with a wider radius tolerates more, up to the cap.
 */
export const accuracyLimit = (radiusM: number): number => Math.min(Math.max(150, radiusM), 500);
export const MIN_RADIUS_M = 50;
export const MAX_RADIUS_M = 1000;

const DAY_MS = 86_400_000;
const IST_MS = 330 * 60_000;

/** The calendar date in India, as YYYY-MM-DD. */
export const istDate = (at: Date): string => new Date(at.getTime() + IST_MS).toISOString().slice(0, 10);

/** The time of day in India, as HH:MM. */
export const istTime = (at: Date): string => new Date(at.getTime() + IST_MS).toISOString().slice(11, 16);

/** A date and HH:MM in India time as an instant. */
export const istInstant = (date: string, time: string): Date => new Date(`${date}T${time}:00+05:30`);

export interface Slot {
  weekday: number;
  startTime: string;
  endTime: string;
  createdAt: Date;
  opensBeforeMin?: number;
  closesBeforeEndMin?: number;
}

/**
 * The sessions the weekly slots give between two India dates (both included). A slot gives none that
 * ended before it was added, so a new schedule never invents past absences.
 */
export function slotSessions(slots: Slot[], fromDate: string, toDate: string): Timed[] {
  const out: Timed[] = [];
  const last = Date.parse(`${toDate}T00:00:00Z`);
  for (let day = Date.parse(`${fromDate}T00:00:00Z`); day <= last; day += DAY_MS) {
    const date = new Date(day).toISOString().slice(0, 10);
    const weekday = new Date(day).getUTCDay();
    for (const s of slots) {
      if (s.weekday !== weekday) continue;
      const startsAt = istInstant(date, s.startTime);
      const endsAt = istInstant(date, s.endTime);
      const { opensBeforeMin, closesBeforeEndMin } = s;
      if (endsAt > s.createdAt) out.push({ startsAt, endsAt, opensBeforeMin, closesBeforeEndMin });
    }
  }
  return out;
}

export const isOpen = (s: Timed, now: Date): boolean => now >= opensAt(s) && now <= closesAt(s);

/** Why a position cannot be accepted, or the measured distance when it can. */
export function judgePosition(
  ground: { latitude: number; longitude: number; radiusM: number },
  at: { latitude: number; longitude: number; accuracy: number },
): { ok: true; distanceM: number } | { ok: false; reason: string } {
  if (at.accuracy > accuracyLimit(ground.radiusM)) {
    return {
      ok: false,
      reason: `Your device only knows where you are to within ${Math.round(at.accuracy)} m. Use a phone with GPS and precise location on, step outside and try again, or ask your manager to mark you present.`,
    };
  }
  const distanceM = distanceMetres({ lat: at.latitude, lng: at.longitude }, { lat: ground.latitude, lng: ground.longitude });
  if (distanceM > ground.radiusM) {
    const away = distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${distanceM} m`;
    return { ok: false, reason: `You are ${away} from the ground. Check in within ${ground.radiusM} m of it.` };
  }
  return { ok: true, distanceM };
}

export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'NOT_YET';

/** A hand-marked presence is never "late": the manager's time of marking says nothing about arrival. */
export function statusOf(
  session: Timed,
  record: { markedAt: Date; removedAt: Date | null; recordedById: string | null } | null | undefined,
  now: Date,
): AttendanceStatus {
  if (record && !record.removedAt) {
    return !record.recordedById && record.markedAt.getTime() > session.startsAt.getTime() + LATE_AFTER_MS ? 'LATE' : 'PRESENT';
  }
  return now <= closesAt(session) ? 'NOT_YET' : 'ABSENT';
}
