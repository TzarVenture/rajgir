/**
 * A support topic id, e.g. BIB_EXPO or ROSTER_UPLOAD. Every dashboard offers its own topics (runner, volunteer,
 * influencer and the six partner portals), so the API checks the FORMAT only: a new portal can add topics without
 * a backend change, and a form can never fail silently because its topic was missing from a list here.
 */
export const SUPPORT_TOPIC_PATTERN = /^[A-Z][A-Z0-9_]{1,39}$/;

export const SUPPORT_PRIORITIES = ['NORMAL', 'URGENT'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

/** What we promise the sender, shown right after they submit. */
export function expectedResolution(priority: SupportPriority): string {
  return priority === 'URGENT' ? 'Within 2 - 4 hours (Priority Race Operations)' : 'Within 24 hours (Helpdesk SLA)';
}
