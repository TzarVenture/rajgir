import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatService } from '../chat/chat.service';
import { decodeCursor, encodeCursor } from '../feed/feed.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { publicFileUrl } from '../storage/public-url';
import { displayName } from '../users/users.service';
import { PEOPLE_PAGE_SIZE, REQUEST_NOTICE_MS, SEARCH_LIMIT, SUGGESTION_LIMIT, type Relation, connectedWith, connectionState, reachableRunner, searchWords } from './connections.rules';

export const CONNECT_PATH = '/dashboard/runner/connect';
export type ConnectionList = 'connections' | 'requests' | 'sent';

function cardSelect(viewerId: string) {
  return {
    id: true,
    firstName: true,
    lastName: true,
    avatarKey: true,
    runnerFollowers: { where: { followerId: viewerId }, select: { followerId: true, status: true } },
    runnerFollowing: { where: { followingId: viewerId }, select: { followerId: true, status: true } },
    // Helps tell two people with the same name apart, without showing anything the viewer could not already see.
    communityMemberships: {
      where: { community: { deletedAt: null, members: { some: { userId: viewerId } } } },
      select: { community: { select: { name: true } } },
      take: 2,
    },
  } satisfies Prisma.UserSelect;
}

type CardRow = Prisma.UserGetPayload<{ select: ReturnType<typeof cardSelect> }>;

/** Never includes email, phone or city. */
function cardView(viewerId: string, user: CardRow) {
  return {
    id: user.id,
    name: displayName(user) || 'Runner',
    avatarUrl: publicFileUrl(user.avatarKey),
    sharedCommunities: user.communityMemberships.map((m) => m.community.name),
    connection: connectionState(viewerId, [...user.runnerFollowers, ...user.runnerFollowing]),
  };
}

export type RunnerCard = ReturnType<typeof cardView>;

/**
 * Runners connecting with each other. One sends a request; once the other accepts, both see each other's statuses, and
 * either can disconnect. Stored as one RunnerFollow row per pair (follower = who asked). Blocks are the chat blocks:
 * blocking (here or in chat) removes the connection, and a blocked pair cannot find each other.
 */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly notifications: NotificationsService,
  ) {}

  async summary(viewerId: string) {
    const other = reachableRunner(viewerId);
    const [connections, requests, sent] = await Promise.all([
      this.prisma.user.count({ where: { AND: [other, connectedWith(viewerId)] } }),
      this.prisma.runnerFollow.count({ where: { followingId: viewerId, status: 'PENDING', follower: other } }),
      this.prisma.runnerFollow.count({ where: { followerId: viewerId, status: 'PENDING', following: other } }),
    ]);
    return { connections, requests, sent };
  }

  async search(viewerId: string, query: string): Promise<{ people: RunnerCard[] }> {
    const words = searchWords(query);
    if (words.length === 0) return { people: [] };
    const rows = await this.prisma.user.findMany({
      where: {
        ...reachableRunner(viewerId),
        AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }] })),
      },
      select: cardSelect(viewerId),
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
      take: SEARCH_LIMIT,
    });
    return { people: rows.map((r) => cardView(viewerId, r)) };
  }

  /** Runners from the viewer's communities with whom there is no connection or request yet. */
  async suggestions(viewerId: string): Promise<{ people: RunnerCard[] }> {
    const rows = await this.prisma.user.findMany({
      where: {
        ...reachableRunner(viewerId),
        communityMemberships: { some: { community: { deletedAt: null, members: { some: { userId: viewerId } } } } },
        runnerFollowers: { none: { followerId: viewerId } },
        runnerFollowing: { none: { followingId: viewerId } },
      },
      select: cardSelect(viewerId),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: SUGGESTION_LIMIT,
    });
    return { people: rows.map((r) => cardView(viewerId, r)) };
  }

  /** Newest first. `requests` are waiting for the viewer's answer, `sent` for someone else's. */
  async list(viewerId: string, kind: ConnectionList, rawCursor?: string): Promise<{ people: RunnerCard[]; nextCursor: string | null }> {
    const after = rawCursor ? decodeCursor(rawCursor) : null;
    if (rawCursor && !after) throw new BadRequestException('That page link is not valid. Reload the page.');
    const status = kind === 'connections' ? ('ACCEPTED' as const) : ('PENDING' as const);
    const other = reachableRunner(viewerId);
    const take = PEOPLE_PAGE_SIZE + 1;
    const older = (id: 'followerId' | 'followingId') =>
      after ? { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, [id]: { lt: after.id } }] } : {};
    const orderBy = (id: 'followerId' | 'followingId') => [{ createdAt: 'desc' as const }, { [id]: 'desc' as const }];

    // A connection can be on either side of the row, so both are read and merged.
    const [asked, received] = await Promise.all([
      kind === 'requests'
        ? []
        : this.prisma.runnerFollow.findMany({
            where: { followerId: viewerId, status, following: other, ...older('followingId') },
            orderBy: orderBy('followingId'),
            take,
            select: { createdAt: true, following: { select: cardSelect(viewerId) } },
          }),
      kind === 'sent'
        ? []
        : this.prisma.runnerFollow.findMany({
            where: { followingId: viewerId, status, follower: other, ...older('followerId') },
            orderBy: orderBy('followerId'),
            take,
            select: { createdAt: true, follower: { select: cardSelect(viewerId) } },
          }),
    ]);
    const rows = [...asked.map((r) => ({ createdAt: r.createdAt, person: r.following })), ...received.map((r) => ({ createdAt: r.createdAt, person: r.follower }))]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.person.id.localeCompare(a.person.id));

    const items = rows.slice(0, PEOPLE_PAGE_SIZE);
    const last = items[items.length - 1];
    return {
      people: items.map((r) => cardView(viewerId, r.person)),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last.person.id }) : null,
    };
  }

  private between(a: string, b: string) {
    return { OR: [{ followerId: a, followingId: b }, { followerId: b, followingId: a }] };
  }

  private async relation(viewerId: string, otherId: string): Promise<Relation> {
    const rows = await this.prisma.runnerFollow.findMany({ where: this.between(viewerId, otherId), select: { followerId: true, status: true } });
    return { connection: connectionState(viewerId, rows) };
  }

  /** Sends a request. Asking twice changes nothing; asking someone who already asked you accepts theirs. */
  async connect(viewer: { id: string; name: string }, otherId: string): Promise<Relation> {
    if (otherId === viewer.id) throw new BadRequestException('You cannot connect with yourself.');
    // A block answers the same as a missing person, so nobody can tell they were blocked.
    const target = await this.prisma.user.findFirst({ where: { AND: [{ id: otherId }, reachableRunner(viewer.id)] }, select: { id: true } });
    if (!target) throw new NotFoundException('This runner is not available.');
    const { connection } = await this.relation(viewer.id, otherId);
    if (connection === 'INCOMING') return this.accept(viewer, otherId);
    if (connection !== 'NONE') return { connection };
    const { count } = await this.prisma.runnerFollow.createMany({ data: [{ followerId: viewer.id, followingId: otherId }], skipDuplicates: true });
    if (count) await this.notifyRequest(viewer.name, otherId);
    return this.relation(viewer.id, otherId);
  }

  private async notifyRequest(name: string, userId: string) {
    const title = `${name} wants to connect with you`;
    const href = `${CONNECT_PATH}?tab=requests`;
    const recent = await this.prisma.notification.findFirst({
      where: { userId, title: title.slice(0, 180), href, createdAt: { gt: new Date(Date.now() - REQUEST_NOTICE_MS) } },
      select: { id: true },
    });
    if (recent) return;
    await this.notifications.notifyUser({ userId, category: 'SYSTEM', title, message: 'Accept the request to see each other\'s statuses.', href });
  }

  /** Cancels a request or ends the connection, for both. The other runner is not told. */
  async disconnect(viewerId: string, otherId: string): Promise<Relation> {
    await this.prisma.runnerFollow.deleteMany({ where: this.between(viewerId, otherId) });
    return { connection: 'NONE' };
  }

  async accept(viewer: { id: string; name: string }, requesterId: string): Promise<Relation> {
    // Only a request that is still waiting: one that was cancelled meanwhile must not come back.
    const { count } = await this.prisma.runnerFollow.updateMany({
      where: { followerId: requesterId, followingId: viewer.id, status: 'PENDING', follower: reachableRunner(viewer.id) },
      data: { status: 'ACCEPTED', acceptedAt: new Date() },
    });
    if (count) {
      // Both may have asked at the same moment: one row is enough.
      await this.prisma.runnerFollow.deleteMany({ where: { followerId: viewer.id, followingId: requesterId } });
      await this.notifications.notifyUser({
        userId: requesterId,
        category: 'SYSTEM',
        title: `${viewer.name} accepted your request`,
        message: 'You can now see each other\'s statuses.',
        href: '/status',
      });
    }
    const relation = await this.relation(viewer.id, requesterId);
    if (relation.connection !== 'CONNECTED') throw new NotFoundException('This request is no longer waiting.');
    return relation;
  }

  /** The other runner is not told. */
  async decline(viewerId: string, requesterId: string): Promise<Relation> {
    await this.prisma.runnerFollow.deleteMany({ where: { followerId: requesterId, followingId: viewerId, status: 'PENDING' } });
    return this.relation(viewerId, requesterId);
  }

  async block(viewerId: string, otherId: string): Promise<Relation> {
    await this.chat.block(viewerId, otherId);
    return { connection: 'NONE' };
  }

  async unblock(viewerId: string, otherId: string): Promise<Relation> {
    await this.chat.unblock(viewerId, otherId);
    return { connection: 'NONE' };
  }

  /** Everyone the viewer blocked, in chat or here. */
  async blocked(viewerId: string) {
    return { people: await this.chat.blockedPeople(viewerId) };
  }
}
