/**
 * Topics a signed-in participant can raise a support ticket about. The ids match the dashboards' forms
 * (frontend/src/lib/supportData.ts: runner, volunteer and influencer topic lists).
 */
export const SUPPORT_TOPIC_IDS = [
  'BIB_EXPO',
  'CATEGORY_CHANGE',
  'MEDICAL_UPDATE',
  'BILLING_GST',
  'RACE_DAY_LOGISTICS',
  'SHIFT_ALLOCATION',
  'KIT_UNIFORM',
  'MEALS_TRANSPORT',
  'CERTIFICATE_ATTENDANCE',
  'INCIDENT_ESCALATION',
  'PRESS_PASS',
  'DRONE_EQUIPMENT',
  'DELIVERABLES_CONTENT',
  'PROMO_AFFILIATE',
  'ATHLETE_INTERVIEWS',
  'OTHER',
] as const;

export const SUPPORT_PRIORITIES = ['NORMAL', 'URGENT'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

/** What we promise the sender, shown right after they submit. */
export function expectedResolution(priority: SupportPriority): string {
  return priority === 'URGENT' ? 'Within 2 - 4 hours (Priority Race Operations)' : 'Within 24 hours (Helpdesk SLA)';
}
