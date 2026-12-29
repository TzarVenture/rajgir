/* Pure rules of the 24-hour status. No database, no network. */

export const STATUS_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const MAX_STATUS_LENGTH = 500;
/** Most statuses one runner can have showing at the same time. */
export const MAX_ACTIVE_STATUSES = 20;
export const MAX_PEOPLE = 50;
export const MAX_VIEWERS = 200;
/** Longest a signed link to a photo or video works. */
export const MAX_LINK_SECONDS = 60 * 60;

export const STATUS_BACKGROUNDS = ['red', 'gold', 'green', 'blue', 'purple', 'ink'] as const;
export type StatusBackground = (typeof STATUS_BACKGROUNDS)[number];

/** A link never outlives the status it belongs to. */
export function linkSeconds(expiresAt: Date, now = new Date()): number {
  return Math.max(1, Math.min(MAX_LINK_SECONDS, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)));
}

/** People with something new first, then whoever posted last. */
export function orderPeople<T extends { hasUnseen: boolean; latestAt: string }>(people: T[]): T[] {
  return [...people].sort((a, b) => Number(b.hasUnseen) - Number(a.hasUnseen) || b.latestAt.localeCompare(a.latestAt));
}
