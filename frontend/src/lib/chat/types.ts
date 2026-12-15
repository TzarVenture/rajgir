/** Shapes returned by the chat API (backend/src/modules/chat/chat.service.ts). */
/** The quoted message shown above a reply. */
export interface ChatReply {
  id: string;
  body: string | null;
  deleted: boolean;
  sender: { id: string; name: string } | null;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  /** null once removed. */
  body: string | null;
  deleted: boolean;
  createdAt: string;
  sender: { id: string; name: string; staff: boolean; avatarUrl?: string | null } | null;
  replyTo: ChatReply | null;
  /** Browser only: a message that has not been confirmed by the server yet, or could not be sent. */
  local?: { status: "sending" | "failed"; error?: string };
}

export interface ChatChannel {
  id: string;
  kind: "PUBLIC" | "ROLE" | "DIRECT" | "COMMUNITY";
  name: string;
  description: string | null;
  canPost: boolean;
  unread: number;
  peer: { id: string; name: string; avatarUrl?: string | null } | null;
  /** DIRECT only: when the other person last read the chat (read ticks). */
  peerReadAt: string | null;
  /** COMMUNITY only: the community this group chat belongs to (its info page is /community/{id}). */
  communityId?: string | null;
  /** COMMUNITY only: how many people are in the group chat. */
  memberCount: number | null;
  /** COMMUNITY only: I own the community, so I may remove anyone's message. */
  canModerate?: boolean;
  /** COMMUNITY only: frozen by the organisers (read-only). */
  frozen?: boolean;
  /** COMMUNITY only: only the owner and admins can send messages. */
  adminsOnly?: boolean;
  /** DIRECT only: newest message shown as the list preview (body is null when it was removed). */
  lastMessage: { body: string | null; at: string; mine: boolean } | null;
}

export interface ChatBlocked {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

export interface ChatPerson {
  id: string;
  name: string;
  role: string | null;
  avatarUrl?: string | null;
}

export interface ChatMe {
  id: string;
  name: string;
  staff: boolean;
  avatarUrl?: string | null;
}

export const MAX_MESSAGE_LENGTH = 1000;

/** Keep in step with REPORT_REASONS in backend/src/modules/chat/chat.rules.ts. */
export const REPORT_REASONS = ["Harassment or abuse", "Spam or scam", "Inappropriate content", "Impersonation", "Other"] as const;
