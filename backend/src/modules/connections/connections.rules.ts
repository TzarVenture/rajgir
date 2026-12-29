import type { Prisma } from '@prisma/client';

export const PEOPLE_PAGE_SIZE = 20;
export const SEARCH_LIMIT = 20;
export const SUGGESTION_LIMIT = 12;
/** A connection request notifies the same person at most once in this time, however often it is cancelled and sent again. */
export const REQUEST_NOTICE_MS = 24 * 60 * 60 * 1000;

/** Where the viewer stands with another runner. REQUESTED: the viewer asked. INCOMING: they asked. */
export type ConnectionState = 'NONE' | 'REQUESTED' | 'INCOMING' | 'CONNECTED';

export interface Relation {
  connection: ConnectionState;
}

/**
 * The state from the rows between two runners. A connection is one row (who asked, who was asked); once accepted it
 * counts for both of them.
 */
export function connectionState(viewerId: string, rows: { followerId: string; status: 'PENDING' | 'ACCEPTED' }[]): ConnectionState {
  if (rows.some((r) => r.status === 'ACCEPTED')) return 'CONNECTED';
  if (rows.some((r) => r.followerId === viewerId)) return 'REQUESTED';
  return rows.length ? 'INCOMING' : 'NONE';
}

/** People connected with the viewer, whoever sent the request. */
export function connectedWith(viewerId: string) {
  return {
    OR: [
      { runnerFollowers: { some: { followerId: viewerId, status: 'ACCEPTED' } } },
      { runnerFollowing: { some: { followingId: viewerId, status: 'ACCEPTED' } } },
    ],
  } satisfies Prisma.UserWhereInput;
}

/** The words of a name search, or none when it is too short to search for. */
export function searchWords(query: string): string[] {
  const q = query.trim().replace(/\s+/g, ' ');
  return q.length < 2 ? [] : q.split(' ').slice(0, 3);
}

/** No block between the viewer and this person, whoever made it. */
export function notBlockedWith(viewerId: string) {
  return {
    chatBlocksMade: { none: { blockedId: viewerId } },
    chatBlocksReceived: { none: { blockerId: viewerId } },
  } satisfies Prisma.UserWhereInput;
}

/** The other runners a runner may find and connect with. */
export function reachableRunner(viewerId: string) {
  return { id: { not: viewerId }, role: 'RUNNER', status: 'ACTIVE', ...notBlockedWith(viewerId) } satisfies Prisma.UserWhereInput;
}
