import { Role, type AccountStatus, type ChatChannelKind } from '@prisma/client';
import { STAFF_ROLES } from '../../common/constants/roles';

/** Longest message accepted (matches the chat_messages.body column). */
export const MAX_MESSAGE_LENGTH = 1000;

/** The few fields the chat rules need about a person. */
export interface ChatActor {
  id: string;
  role: Role | null;
  status: AccountStatus;
}

/** The few fields the chat rules need about a channel. */
export interface ChannelRules {
  kind: ChatChannelKind;
  allowedRoles: Role[];
  staffOnlyPost: boolean;
  isArchived: boolean;
}

export const isStaff = (role: Role | null | undefined): boolean => !!role && STAFF_ROLES.includes(role);

/** Signed-in people who finished onboarding may use chat (approved or waiting for approval). Suspended accounts may not. */
export function canUseChat(actor: ChatActor): boolean {
  return actor.role !== null && (actor.status === 'ACTIVE' || actor.status === 'PENDING_APPROVAL');
}

/** PUBLIC/ROLE channels only. DIRECT and COMMUNITY chats are open to their members, which the caller checks separately. */
export function canSeeGroupChannel(actor: ChatActor, channel: ChannelRules): boolean {
  if (!canUseChat(actor) || channel.isArchived || channel.kind === 'DIRECT' || channel.kind === 'COMMUNITY') return false;
  if (channel.kind === 'PUBLIC') return true;
  return isStaff(actor.role) || (actor.role !== null && channel.allowedRoles.includes(actor.role));
}

export function canPostInGroupChannel(actor: ChatActor, channel: ChannelRules): boolean {
  if (!canSeeGroupChannel(actor, channel)) return false;
  return !channel.staffOnlyPost || isStaff(actor.role);
}

/** The key that identifies a pair of people, the same whichever of them starts the chat. */
export function dmKeyFor(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export type BodyCheck = { ok: true; body: string } | { ok: false; reason: string };

/** Plain text only: trims, drops control characters, and enforces 1..1000 characters. */
export function checkBody(raw: unknown): BodyCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'Message must be text.' };
  // eslint-disable-next-line no-control-regex
  const body = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!body) return { ok: false, reason: 'Message is empty.' };
  if (body.length > MAX_MESSAGE_LENGTH) return { ok: false, reason: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).` };
  return { ok: true, body };
}

/** Sliding-window limiter per key (in memory: one backend instance). */
export class SendLimiter {
  private readonly hits = new Map<string, number[]>();
  constructor(
    private readonly limit = 20,
    private readonly windowMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** True when this send is allowed (and records it). */
  allow(key: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    return true;
  }

  /** Drop idle keys so the map cannot grow forever. */
  sweep(): void {
    const t = this.now();
    for (const [key, hits] of this.hits) {
      if (!hits.some((h) => t - h < this.windowMs)) this.hits.delete(key);
    }
  }
}

/** Why someone can report a chat partner. Stored as plain text on the report. */
export const REPORT_REASONS = ['Harassment or abuse', 'Spam or scam', 'Inappropriate content', 'Impersonation', 'Other'] as const;

/** How many of the latest messages are saved with a report as evidence. */
export const REPORT_EVIDENCE_MESSAGES = 20;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_RE.test(value);
