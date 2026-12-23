import { Prisma } from '@prisma/client';

type Db = Prisma.TransactionClient | { sponsorMessage: Prisma.TransactionClient['sponsorMessage'] };

export const TERMS_STATUS = {
  SENT: 'SENT',
  ACCEPTED: 'ACCEPTED',
  CHANGES_REQUESTED: 'CHANGES_REQUESTED',
  WITHDRAWN: 'WITHDRAWN',
  SUPERSEDED: 'SUPERSEDED',
} as const;

export const SPONSOR_PAYMENT_STATUS = { REQUESTED: 'REQUESTED', PAID: 'PAID', CANCELLED: 'CANCELLED' } as const;
export const SPONSOR_ORDER_STATUS = { CREATED: 'CREATED', PAID: 'PAID', REFUND_DUE: 'REFUND_DUE' } as const;

export const DELIVERABLE_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;
export const DELIVERABLE_OWNERS = ['ORGANISER', 'SPONSOR'] as const;
export const MESSAGE_TOPICS = ['GENERAL', 'APPLICATION', 'TERMS', 'PAYMENT', 'OFFER', 'GIVEAWAY', 'DELIVERABLE'] as const;
export type MessageTopic = (typeof MESSAGE_TOPICS)[number];

/** The ledger "distance" label of sponsorship payments (keeps them out of race-entry revenue). */
export const SPONSOR_LEDGER_LABEL = 'Sponsorship';

/** Largest amount one request may carry (₹2 crore), so the paise value always fits the gateway and the database. */
export const MAX_SPONSOR_PAYMENT_INR = 20_000_000;

/** A payment request is reminded once, this many days before its due date. */
export const PAYMENT_REMINDER_DAYS = 3;

/** How often the reminder sweep runs. */
export const SPONSOR_SWEEP_MS = 60 * 60 * 1000;

/** Where each side opens a sponsor's deal. */
export const ADMIN_DEAL_HREF = (sponsorId: string) => `/admin/sponsor-deals/${sponsorId}`;
export const SPONSOR_HREF = {
  deal: '/dashboard/sponsor/deal',
  payments: '/dashboard/sponsor/payments',
  checklist: '/dashboard/sponsor/checklist',
  items: '/dashboard/sponsor/deliverables',
} as const;

/**
 * Records a decision or event in the sponsor's message history as a SYSTEM line, so both sides keep the full record
 * (notes are never overwritten). Never throws: the history must not block the action it describes.
 */
export async function logSponsorEvent(
  db: Db,
  sponsorId: string,
  body: string,
  topic: MessageTopic = 'GENERAL',
  refId: string | null = null,
) {
  try {
    await db.sponsorMessage.create({
      data: { sponsorId, authorName: 'Rajgir Marathon', authorType: 'SYSTEM', body: body.slice(0, 2000), topic, refId },
    });
  } catch {
    /* history is best effort */
  }
}

/** "₹1,50,000" */
export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Turns the inclusions text of accepted terms into checklist items: one per non-empty line, bullets removed. */
export function inclusionItems(inclusions: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of inclusions.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '').trim().slice(0, 200);
    const key = line.toLowerCase();
    if (line.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= 40) break;
  }
  return out;
}

/** "2026-12-23" (UTC calendar day) */
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
