import type { ApiRunnerRef, ApiStatus, ApiStatusBackground, ApiStatusFeed } from "@/lib/api";

/* Pure helpers of the 24-hour status. No network, no React. */

export const MAX_STATUS_LENGTH = 500;

/** Every colour is dark enough for white text. */
export const STATUS_COLOURS: Record<ApiStatusBackground, { label: string; css: string }> = {
  red: { label: "Red", css: "#C8141C" },
  gold: { label: "Gold", css: "#8F6200" },
  green: { label: "Green", css: "#137A45" },
  blue: { label: "Blue", css: "#1F4FB5" },
  purple: { label: "Purple", css: "#6B3FA0" },
  ink: { label: "Black", css: "#16161A" },
};
export const COLOUR_KEYS = Object.keys(STATUS_COLOURS) as ApiStatusBackground[];

/** "5h left", "12m left", "less than a minute left". */
export function timeLeft(expiresAt: string, now: number): string {
  const minutes = Math.floor((new Date(expiresAt).getTime() - now) / 60_000);
  if (minutes < 1) return "less than a minute left";
  return minutes < 60 ? `${minutes}m left` : `${Math.floor(minutes / 60)}h left`;
}

/** Leaves out what has passed its 24 hours, and people with nothing left. */
export function dropExpired(feed: ApiStatusFeed, now: number): ApiStatusFeed {
  const live = (s: ApiStatus) => new Date(s.expiresAt).getTime() > now;
  return {
    mine: feed.mine.filter(live),
    people: feed.people.map((p) => ({ ...p, statuses: p.statuses.filter(live) })).filter((p) => p.statuses.length > 0),
  };
}

const refresh = (people: ApiStatusFeed["people"]) =>
  people.filter((p) => p.statuses.length > 0).map((p) => ({ ...p, hasUnseen: p.statuses.some((s) => !s.seen) }));

export function withSeen(feed: ApiStatusFeed, id: string): ApiStatusFeed {
  return { ...feed, people: refresh(feed.people.map((p) => ({ ...p, statuses: p.statuses.map((s) => (s.id === id ? { ...s, seen: true } : s)) }))) };
}

export function without(feed: ApiStatusFeed, id: string): ApiStatusFeed {
  return {
    mine: feed.mine.filter((s) => s.id !== id),
    people: refresh(feed.people.map((p) => ({ ...p, statuses: p.statuses.filter((s) => s.id !== id) }))),
  };
}

export interface StatusGroup {
  person: ApiRunnerRef;
  statuses: ApiStatus[];
}

/** The order fixed when the viewer opens, so refreshing the list never moves the person who is watching. */
export type Queue = Array<{ personId: string; ids: string[]; start: number }>;
export interface Position {
  person: number;
  item: number;
}

/** Each person starts at their first unseen status, or at the beginning when all are seen. */
export function buildQueue(groups: StatusGroup[]): Queue {
  return groups.map((g) => ({ personId: g.person.id, ids: g.statuses.map((s) => s.id), start: Math.max(g.statuses.findIndex((s) => !s.seen), 0) }));
}

/** The next status, then the next person; null at the very end. */
export function nextPosition(queue: Queue, at: Position): Position | null {
  if (at.item + 1 < queue[at.person].ids.length) return { ...at, item: at.item + 1 };
  return nextPerson(queue, at);
}

export function nextPerson(queue: Queue, at: Position): Position | null {
  const next = queue[at.person + 1];
  return next ? { person: at.person + 1, item: next.start } : null;
}

/** The status before, then the previous person's last one; stays put at the very beginning. */
export function previousPosition(queue: Queue, at: Position): Position {
  if (at.item > 0) return { ...at, item: at.item - 1 };
  const before = queue[at.person - 1];
  return before ? { person: at.person - 1, item: before.ids.length - 1 } : at;
}

export function previousPerson(queue: Queue, at: Position): Position {
  const before = queue[at.person - 1];
  return before ? { person: at.person - 1, item: before.start } : { ...at, item: 0 };
}
