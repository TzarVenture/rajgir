/**
 * Registration window of a race category (race_categories.registration_opens_at / _closes_at).
 *
 * One rule, used everywhere a place can be taken (runner registration, choosing a race later in the
 * portal, organisation rosters) and by the public list: a category takes entries only while it is
 * active (staff switch) AND inside its window. A null side means "no limit on that side".
 * The web app mirrors this rule in frontend/src/lib/raceCategory.ts for display only; the API
 * decides (reserveCategoryPlaces checks it under the category row lock).
 */
export type RegistrationState = 'OPEN' | 'NOT_YET_OPEN' | 'CLOSED';

export interface RegistrationWindow {
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

export function registrationState(window: RegistrationWindow, now: Date = new Date()): RegistrationState {
  const t = now.getTime();
  if (window.registrationOpensAt && t < window.registrationOpensAt.getTime()) return 'NOT_YET_OPEN';
  if (window.registrationClosesAt && t >= window.registrationClosesAt.getTime()) return 'CLOSED';
  return 'OPEN';
}

/** Date and time in IST, as shown to runners ("12 Jan 2027, 10:00 am"). */
export function formatIst(date: Date): string {
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

/** Why a category takes no entries right now, for API error messages; null when it is open. */
export function registrationClosedMessage(distance: string, window: RegistrationWindow, now: Date = new Date()): string | null {
  const state = registrationState(window, now);
  if (state === 'NOT_YET_OPEN') return `Registration for ${distance} opens on ${formatIst(window.registrationOpensAt!)} (IST).`;
  if (state === 'CLOSED') return `Registration for ${distance} closed on ${formatIst(window.registrationClosesAt!)} (IST).`;
  return null;
}
