import type { ChatBlocked, ChatChannel, ChatMessage, ChatPerson } from "./types";

/** Calls the chat API through app/api/chat (browser side). Throws Error with a readable message on failure. */
async function call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/chat/${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(typeof data?.error === "string" ? data.error : "Something went wrong. Please try again.");
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return data as T;
}

export const chatApi = {
  channels: () => call<{ channels: ChatChannel[]; directs: ChatChannel[] }>("GET", "channels"),
  messages: (channelId: string, before?: string) =>
    call<{ messages: ChatMessage[]; hasMore: boolean }>("GET", `channels/${channelId}/messages${before ? `?before=${before}` : ""}`),
  read: (channelId: string) => call<void>("POST", "read", { channelId }),
  direct: (userId: string) => call<{ channelId: string }>("POST", "direct", { userId }),
  people: (q: string) => call<ChatPerson[]>("GET", `people?q=${encodeURIComponent(q)}`),
  clear: (channelId: string) => call<void>("POST", `channels/${channelId}/clear`, {}),
  /** reportedUserId: community chats only (a direct chat always reports the other person). */
  report: (channelId: string, reason: string, description?: string, reportedUserId?: string) =>
    call<{ id: string }>("POST", `channels/${channelId}/report`, { reason, description, ...(reportedUserId ? { reportedUserId } : {}) }),
  unread: () => call<{ unread: number }>("GET", "unread"),
  blocked: () => call<ChatBlocked[]>("GET", "blocks"),
  block: (userId: string) => call<void>("POST", "blocks", { userId }),
  unblock: (userId: string) => call<void>("DELETE", `blocks/${userId}`),
  remove: (messageId: string) => call<void>("DELETE", `messages/${messageId}`),
  ticket: () => call<{ ticket: string; expiresAt: number }>("POST", "ticket", {}),
};

/** The API origin the browser opens the WebSocket to (same host the REST API lives on). */
export function socketOrigin(): string {
  const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";
  try {
    return new URL(api).origin;
  } catch {
    return "http://localhost:4000";
  }
}
