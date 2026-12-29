import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ChatChannel, type Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  canPostInGroupChannel,
  canSeeGroupChannel,
  canUseChat,
  checkBody,
  dmKeyFor,
  isStaff,
  isUuid,
  REPORT_EVIDENCE_MESSAGES,
  type ChatActor,
} from './chat.rules';
import { publicFileUrl } from '../storage/public-url';

/** The quoted message shown above a reply. */
export interface ChatReplyView {
  id: string;
  body: string | null;
  deleted: boolean;
  sender: { id: string; name: string } | null;
}

export interface ChatMessageView {
  id: string;
  channelId: string;
  /** null once a moderator or the author removed it. */
  body: string | null;
  deleted: boolean;
  createdAt: string;
  sender: { id: string; name: string; staff: boolean; avatarUrl: string | null } | null;
  replyTo: ChatReplyView | null;
}

interface CommunityChatInfo {
  frozen: boolean;
  adminsOnlyPost: boolean;
  /** The person asking is the owner or an admin. */
  manager: boolean;
}

/** A member can post in a community chat unless it is frozen, or only admins can send and they are not one. */
const communityCanPost = (info: CommunityChatInfo | undefined) => !!info && !info.frozen && (!info.adminsOnlyPost || info.manager);

export interface ChatChannelView {
  id: string;
  kind: 'PUBLIC' | 'ROLE' | 'DIRECT' | 'COMMUNITY';
  name: string;
  description: string | null;
  canPost: boolean;
  unread: number;
  /** DIRECT only: the other person. */
  peer: { id: string; name: string; avatarUrl: string | null } | null;
  /** DIRECT only: when the other person last read this chat (drives the read ticks). */
  peerReadAt: string | null;
  /** COMMUNITY only: how many people are in the group chat. */
  memberCount: number | null;
  /** COMMUNITY only: I own the community, so I may remove anyone's message. */
  canModerate: boolean;
  /** COMMUNITY only: frozen by the organisers (read-only). */
  frozen: boolean;
  /** COMMUNITY only: "Send messages: only admins" is on. */
  adminsOnly: boolean;
  /** COMMUNITY only: the community this group chat belongs to (its info page is /community/<id>). */
  communityId: string | null;
  /** DIRECT only: the newest message I can see (for the list preview); null for an empty chat. */
  lastMessage: { body: string | null; at: string; mine: boolean } | null;
}

type SenderRow = { id: string; firstName: string; lastName: string; role: Role | null; avatarKey?: string | null } | null;
type MessageRow = {
  id: string;
  channelId: string;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
  sender: SenderRow;
  replyTo: { id: string; body: string; deletedAt: Date | null; sender: SenderRow } | null;
};

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const senderSelect = { select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true } } as const;
const messageSelect = {
  id: true,
  channelId: true,
  body: true,
  createdAt: true,
  deletedAt: true,
  sender: senderSelect,
  replyTo: { select: { id: true, body: true, deletedAt: true, sender: senderSelect } },
} as const;

export function toMessageView(m: MessageRow): ChatMessageView {
  const deleted = m.deletedAt !== null;
  return {
    id: m.id,
    channelId: m.channelId,
    body: deleted ? null : m.body,
    deleted,
    createdAt: m.createdAt.toISOString(),
    sender: m.sender ? { id: m.sender.id, name: fullName(m.sender), staff: isStaff(m.sender.role), avatarUrl: publicFileUrl(m.sender.avatarKey) } : null,
    replyTo: m.replyTo
      ? {
        id: m.replyTo.id,
        deleted: m.replyTo.deletedAt !== null,
        body: m.replyTo.deletedAt !== null ? null : m.replyTo.body,
        sender: m.replyTo.sender ? { id: m.replyTo.sender.id, name: fullName(m.replyTo.sender) } : null,
      }
      : null,
  };
}

/**
 * All chat rules. The signed-in person is always re-read from the database (never trusted from a token or a
 * socket), so a suspended or deleted account stops being able to read or send immediately.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) { }

  /** The current account, or Forbidden when it may not use chat. */
  async actor(userId: string): Promise<ChatActor> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true } });
    if (!user || !canUseChat(user)) throw new ForbiddenException('Chat is not available for this account.');
    return user;
  }

  /** Ids of every channel the person may read right now (used to subscribe their socket). */
  async visibleChannelIds(userId: string): Promise<string[]> {
    const actor = await this.actor(userId);
    return (await this.visibleChannels(actor)).map((c) => c.id);
  }

  private async visibleChannels(actor: ChatActor): Promise<ChatChannel[]> {
    const [groups, directs] = await Promise.all([
      this.prisma.chatChannel.findMany({ where: { kind: { in: ['PUBLIC', 'ROLE'] }, isArchived: false }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      // Direct chats and community group chats are open only to the people with a membership row.
      this.prisma.chatChannel.findMany({ where: { kind: { in: ['DIRECT', 'COMMUNITY'] }, isArchived: false, members: { some: { userId: actor.id } } } }),
    ]);
    return [...groups.filter((c) => canSeeGroupChannel(actor, c)), ...directs];
  }

  async listChannels(userId: string): Promise<{ channels: ChatChannelView[]; directs: ChatChannelView[] }> {
    const actor = await this.actor(userId);
    const channels = await this.visibleChannels(actor);
    const ids = channels.map((c) => c.id);

    const directIds = channels.filter((c) => c.kind === 'DIRECT').map((c) => c.id);
    const peers = directIds.length
      ? await this.prisma.chatMember.findMany({
        where: { channelId: { in: directIds }, userId: { not: userId } },
        select: { channelId: true, lastReadAt: true, user: { select: { id: true, firstName: true, lastName: true, avatarKey: true } } },
      })
      : [];
    const peerOf = new Map(peers.map((p) => [p.channelId, { id: p.user.id, name: fullName(p.user), avatarUrl: publicFileUrl(p.user.avatarKey), readAt: p.lastReadAt }]));
    const unread = await this.unreadByChannel(userId, ids);
    const communityIds = channels.filter((c) => c.kind === 'COMMUNITY').map((c) => c.id);
    const counts = communityIds.length ? await this.prisma.chatMember.groupBy({ by: ['channelId'], where: { channelId: { in: communityIds } }, _count: { _all: true } }) : [];
    const memberCount = new Map(counts.map((c) => [c.channelId, c._count._all]));
    const communityInfo = await this.communityInfo(channels.filter((c) => c.kind === 'COMMUNITY'), actor.id);
    const last = await this.lastMessages(userId, [...directIds, ...communityIds]);

    const views = channels.map(
      (c): ChatChannelView => ({
        id: c.id,
        kind: c.kind,
        name: c.kind === 'DIRECT' ? (peerOf.get(c.id)?.name ?? 'Direct message') : c.name,
        description: c.description,
        canPost: c.kind === 'DIRECT' || (c.kind === 'COMMUNITY' ? communityCanPost(communityInfo.get(c.id)) : canPostInGroupChannel(actor, c)),
        memberCount: c.kind === 'COMMUNITY' ? (memberCount.get(c.id) ?? 0) : null,
        canModerate: communityInfo.get(c.id)?.manager ?? false,
        frozen: communityInfo.get(c.id)?.frozen ?? false,
        adminsOnly: communityInfo.get(c.id)?.adminsOnlyPost ?? false,
        communityId: c.kind === 'COMMUNITY' ? (c.communityId ?? null) : null,
        unread: unread.get(c.id) ?? 0,
        peer: peerOf.has(c.id) ? { id: peerOf.get(c.id)!.id, name: peerOf.get(c.id)!.name, avatarUrl: peerOf.get(c.id)!.avatarUrl } : null,
        peerReadAt: c.kind === 'DIRECT' ? (peerOf.get(c.id)?.readAt.toISOString() ?? null) : null,
        lastMessage: last.get(c.id) ?? null,
      }),
    );
    // Newest conversation first; chats with no messages yet go last.
    const newestFirst = (a: ChatChannelView, b: ChatChannelView) => (b.lastMessage?.at ?? '').localeCompare(a.lastMessage?.at ?? '');
    const directs = views.filter((v) => v.kind === 'DIRECT').sort(newestFirst);
    return { channels: views.filter((v) => v.kind !== 'DIRECT').sort((a, b) => (a.kind === 'COMMUNITY' ? 0 : 1) - (b.kind === 'COMMUNITY' ? 0 : 1) || newestFirst(a, b)), directs };
  }

  /**
   * The communities behind these group chats, keyed by channel id: frozen, "only admins send", and whether this
   * person runs it (owner or admin), which lets them post when only admins can and remove anyone's message.
   */
  private async communityInfo(channels: Array<{ id: string; communityId?: string | null }>, actorId: string): Promise<Map<string, CommunityChatInfo>> {
    const byCommunity = new Map(channels.filter((c) => c.communityId).map((c) => [c.communityId as string, c.id]));
    if (byCommunity.size === 0) return new Map();
    const ids = [...byCommunity.keys()];
    const [rows, adminOf] = await Promise.all([
      this.prisma.community.findMany({ where: { id: { in: ids } }, select: { id: true, ownerId: true, frozenAt: true, adminsOnlyPost: true } }),
      this.prisma.communityMember.findMany({ where: { userId: actorId, role: 'ADMIN', communityId: { in: ids } }, select: { communityId: true } }),
    ]);
    const admins = new Set(adminOf.map((a) => a.communityId));
    return new Map(
      rows.map((r) => [
        byCommunity.get(r.id) as string,
        { frozen: r.frozenAt !== null, adminsOnlyPost: r.adminsOnlyPost, manager: r.ownerId === actorId || admins.has(r.id) },
      ]),
    );
  }

  /** The newest visible message of each given chat in one query (messages before "Clear chat" are not shown). */
  private async lastMessages(userId: string, channelIds: string[]): Promise<Map<string, { body: string | null; at: string; mine: boolean }>> {
    if (channelIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ channel_id: string; body: string; created_at: Date; sender_id: string | null; deleted_at: Date | null }[]>(Prisma.sql`
      SELECT DISTINCT ON (m.channel_id) m.channel_id, m.body, m.created_at, m.sender_id, m.deleted_at
      FROM chat_messages m
      JOIN chat_members cm ON cm.channel_id = m.channel_id AND cm.user_id = ${userId}::uuid
      WHERE m.channel_id IN (${Prisma.join(channelIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND (cm.cleared_at IS NULL OR m.created_at > cm.cleared_at)
      ORDER BY m.channel_id, m.created_at DESC
    `);
    return new Map(rows.map((r) => [r.channel_id, { body: r.deleted_at ? null : r.body, at: new Date(r.created_at).toISOString(), mine: r.sender_id === userId }]));
  }

  /**
   * Unread counts for the given channels in one query. Only channels the person has a read marker for count (they
   * have opened them at least once); messages from before "Clear chat" never count.
   */
  private async unreadByChannel(userId: string, channelIds: string[]): Promise<Map<string, number>> {
    if (channelIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ channel_id: string; n: number }[]>(Prisma.sql`
      SELECT m.channel_id, COUNT(*)::int AS n
      FROM chat_messages m
      JOIN chat_members cm ON cm.channel_id = m.channel_id AND cm.user_id = ${userId}::uuid
      WHERE m.channel_id IN (${Prisma.join(channelIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND m.deleted_at IS NULL
        AND m.sender_id IS DISTINCT FROM ${userId}::uuid
        AND m.created_at > GREATEST(cm.last_read_at, COALESCE(cm.cleared_at, '-infinity'::timestamptz))
      GROUP BY m.channel_id
    `);
    return new Map(rows.map((r) => [r.channel_id, Number(r.n)]));
  }

  /** Total unread messages across everything this person can see (the badge on the Chat menu). */
  async unreadTotal(userId: string): Promise<{ unread: number }> {
    const actor = await this.actor(userId);
    const ids = (await this.visibleChannels(actor)).map((c) => c.id);
    let total = 0;
    for (const n of (await this.unreadByChannel(userId, ids)).values()) total += n;
    return { unread: total };
  }

  /** The people this person has a (not blocked) direct chat with: the only people whose online state they may see. */
  async directPeerIds(userId: string): Promise<string[]> {
    const [members, blocks] = await Promise.all([
      this.prisma.chatMember.findMany({
        where: { userId: { not: userId }, channel: { kind: 'DIRECT', members: { some: { userId } } } },
        select: { userId: true },
      }),
      this.prisma.chatBlock.findMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
        select: { blockerId: true, blockedId: true },
      }),
    ]);
    const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    return members.map((m) => m.userId).filter((id) => !blocked.has(id));
  }

  /** The channel if this person may read it; otherwise NotFound (we do not reveal that it exists). */
  private async readableChannel(actor: ChatActor, channelId: string): Promise<ChatChannel> {
    const channel = await this.prisma.chatChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Conversation not found.');
    if (channel.kind === 'DIRECT' || channel.kind === 'COMMUNITY') {
      const member = await this.prisma.chatMember.findUnique({ where: { channelId_userId: { channelId, userId: actor.id } } });
      if (!member) throw new NotFoundException('Conversation not found.');
      return channel;
    }
    if (!canSeeGroupChannel(actor, channel)) throw new NotFoundException('Conversation not found.');
    return channel;
  }

  async messages(userId: string, channelId: string, before?: string, limit = 50): Promise<{ messages: ChatMessageView[]; hasMore: boolean }> {
    const actor = await this.actor(userId);
    await this.readableChannel(actor, channelId);
    const member = await this.prisma.chatMember.findUnique({ where: { channelId_userId: { channelId, userId } }, select: { clearedAt: true } });
    const take = Math.min(Math.max(Math.trunc(limit) || 50, 1), 50);
    let cursor: Date | undefined;
    if (before) {
      const anchor = await this.prisma.chatMessage.findFirst({ where: { id: before, channelId }, select: { createdAt: true } });
      if (!anchor) throw new BadRequestException('Unknown message to page from.');
      cursor = anchor.createdAt;
    }
    const createdAt = { ...(cursor ? { lt: cursor } : {}), ...(member?.clearedAt ? { gt: member.clearedAt } : {}) };
    const rows = await this.prisma.chatMessage.findMany({
      where: { channelId, ...(Object.keys(createdAt).length ? { createdAt } : {}) },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      select: messageSelect,
    });
    const hasMore = rows.length > take;
    return { messages: rows.slice(0, take).reverse().map(toMessageView), hasMore };
  }

  /** Saves a message after every rule has passed. Throws a user-readable error otherwise. */
  async send(userId: string, channelId: string, rawBody: unknown, replyToId?: unknown): Promise<ChatMessageView> {
    const actor = await this.actor(userId);
    const channel = await this.readableChannel(actor, channelId);
    const checked = checkBody(rawBody);
    if ('reason' in checked) throw new BadRequestException(checked.reason);

    if (channel.kind === 'DIRECT') {
      const others = await this.prisma.chatMember.findMany({ where: { channelId, userId: { not: userId } }, select: { userId: true } });
      const peerId = others[0]?.userId;
      if (!peerId) throw new ForbiddenException('This conversation is no longer available.');
      const peer = await this.prisma.user.findUnique({ where: { id: peerId }, select: { id: true, role: true, status: true } });
      if (!peer || !canUseChat(peer)) throw new ForbiddenException('This person cannot receive messages right now.');
      const block = await this.prisma.chatBlock.findFirst({
        where: { OR: [{ blockerId: userId, blockedId: peerId }, { blockerId: peerId, blockedId: userId }] },
        select: { blockerId: true },
      });
      if (block) throw new ForbiddenException('You cannot message this person.');
    } else if (channel.kind === 'COMMUNITY') {
      // Members (checked above) may post, unless the organisers froze the community or only admins can send.
      const info = (await this.communityInfo([channel], userId)).get(channel.id);
      if (info?.frozen) throw new ForbiddenException('This community has been frozen by the organisers. The chat is read-only.');
      if (info?.adminsOnlyPost && !info.manager) throw new ForbiddenException('Only admins can send messages in this community.');
    } else if (!canPostInGroupChannel(actor, channel)) {
      throw new ForbiddenException('Only the organisers can post in this channel.');
    }

    let replyTo: string | null = null;
    if (replyToId !== undefined && replyToId !== null) {
      // The quoted message must be in this same conversation (never quote across chats).
      const target = isUuid(replyToId) ? await this.prisma.chatMessage.findFirst({ where: { id: replyToId, channelId }, select: { id: true } }) : null;
      if (!target) throw new BadRequestException('The message you are replying to is not in this conversation.');
      replyTo = target.id;
    }

    const row = await this.prisma.chatMessage.create({
      data: { channelId, senderId: userId, body: checked.body, replyToId: replyTo },
      select: messageSelect,
    });
    // Sending counts as having read everything up to now.
    await this.markRead(userId, channelId).catch(() => undefined);
    const view = toMessageView(row);
    await this.notifyNewMessage(userId, channelId, channel.kind, view.sender?.name || 'Someone');
    return view;
  }

  /**
   * Bell notifications for a new chat message: only for direct and community chats (organiser
   * channels would ping everyone), never to someone in a block with the sender or who cannot use
   * chat, and without the message text (the bell list is not the place for private content).
   */
  private async notifyNewMessage(senderId: string, channelId: string, kind: string, senderLabel: string) {
    if (kind !== 'DIRECT' && kind !== 'COMMUNITY') return;
    const [members, blocks] = await Promise.all([
      this.prisma.chatMember.findMany({
        where: { channelId, userId: { not: senderId } },
        select: { userId: true, user: { select: { id: true, role: true, status: true } } },
        take: 25,
      }),
      this.prisma.chatBlock.findMany({
        where: { OR: [{ blockerId: senderId }, { blockedId: senderId }] },
        select: { blockerId: true, blockedId: true },
      }),
    ]);
    const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    const userIds = members.filter((m) => m.user && canUseChat(m.user) && !blocked.has(m.userId)).map((m) => m.userId);
    if (!userIds.length) return;
    await this.notifications.notifyUsers({
      userIds,
      category: 'CHAT',
      title: `New message from ${senderLabel}`,
      message: kind === 'DIRECT' ? 'You have a new direct message.' : 'There is a new message in your community chat.',
      href: '/chat',
    });
  }

  /** Returns when it was read and whether the chat is a direct one (only direct chats show read receipts). */
  async markRead(userId: string, channelId: string): Promise<{ readAt: Date; direct: boolean }> {
    const actor = await this.actor(userId);
    const channel = await this.readableChannel(actor, channelId);
    const now = new Date();
    await this.prisma.chatMember.upsert({
      where: { channelId_userId: { channelId, userId } },
      create: { channelId, userId, lastReadAt: now },
      update: { lastReadAt: now },
    });
    return { readAt: now, direct: channel.kind === 'DIRECT' };
  }

  /** "Clear chat": hides everything sent so far from this person only. Direct chats only. */
  async clearChat(userId: string, channelId: string): Promise<void> {
    const actor = await this.actor(userId);
    const channel = await this.readableChannel(actor, channelId);
    if (channel.kind !== 'DIRECT') throw new BadRequestException('Only direct chats can be cleared.');
    const now = new Date();
    await this.prisma.chatMember.update({ where: { channelId_userId: { channelId, userId } }, data: { clearedAt: now, lastReadAt: now } });
  }

  /**
   * Reports someone: the other person in a direct chat, or a named member of a community group chat (someone
   * who is in it or has posted in it). Saves the latest messages as evidence for the moderators.
   */
  async report(userId: string, channelId: string, reason: string, description?: string, reportedUserId?: string): Promise<{ id: string }> {
    const actor = await this.actor(userId);
    const channel = await this.readableChannel(actor, channelId);
    let other: { userId: string } | null;
    if (channel.kind === 'DIRECT') {
      other = await this.prisma.chatMember.findFirst({ where: { channelId, userId: { not: userId } }, select: { userId: true } });
      if (!other) throw new NotFoundException('Conversation not found.');
    } else if (channel.kind === 'COMMUNITY') {
      if (!reportedUserId || !isUuid(reportedUserId)) throw new BadRequestException('Choose the person you are reporting.');
      if (reportedUserId === userId) throw new BadRequestException('You cannot report yourself.');
      const [inChat, posted] = await Promise.all([
        this.prisma.chatMember.findUnique({ where: { channelId_userId: { channelId, userId: reportedUserId } }, select: { userId: true } }),
        this.prisma.chatMessage.findFirst({ where: { channelId, senderId: reportedUserId }, select: { id: true } }),
      ]);
      if (!inChat && !posted) throw new NotFoundException('That person is not in this chat.');
      other = { userId: reportedUserId };
    } else {
      throw new BadRequestException('Only direct and community chats can be reported.');
    }

    const open = await this.prisma.chatReport.findFirst({
      where: { reporterId: userId, reportedUserId: other.userId, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
      select: { id: true },
    });
    if (open) throw new ConflictException('You already reported this person. We are reviewing it.');

    // Evidence ignores "Clear chat" and removed messages stay visible to moderators (flagged as removed).
    const latest = await this.prisma.chatMessage.findMany({
      where: { channelId },
      orderBy: { createdAt: 'desc' },
      take: REPORT_EVIDENCE_MESSAGES,
      select: { id: true, body: true, createdAt: true, deletedAt: true, sender: senderSelect },
    });
    const evidence = latest.reverse().map((m) => ({
      id: m.id,
      senderId: m.sender?.id ?? null,
      senderName: m.sender ? fullName(m.sender) : 'Former member',
      body: m.body,
      deleted: m.deletedAt !== null,
      createdAt: m.createdAt.toISOString(),
    }));

    const row = await this.prisma.chatReport.create({
      data: { reporterId: userId, reportedUserId: other.userId, channelId, reason, description: description?.trim() || null, evidence },
      select: { id: true },
    });
    await this.notifications.notifyAdmins({
      category: 'SYSTEM',
      title: `New chat report: ${reason}`,
      message: `A ${actor.role?.toLowerCase() ?? 'user'} submitted a chat report (${reason}).`,
      href: '/admin/chat-reports',
    });
    return { id: row.id };
  }

  /** Opens (or creates) the private chat with another person. Returns the channel id. */
  async openDirect(userId: string, otherUserId: string): Promise<{ channelId: string; created: boolean }> {
    const actor = await this.actor(userId);
    if (otherUserId === userId) throw new BadRequestException('You cannot message yourself.');
    const other = await this.prisma.user.findUnique({ where: { id: otherUserId }, select: { id: true, role: true, status: true } });
    if (!other || !canUseChat(other)) throw new NotFoundException('That person is not available for chat.');
    const block = await this.prisma.chatBlock.findFirst({
      where: { OR: [{ blockerId: userId, blockedId: otherUserId }, { blockerId: otherUserId, blockedId: userId }] },
      select: { blockerId: true },
    });
    if (block) throw new ForbiddenException('You cannot message this person.');

    const dmKey = dmKeyFor(actor.id, otherUserId);
    const existing = await this.prisma.chatChannel.findUnique({ where: { dmKey }, select: { id: true } });
    if (existing) return { channelId: existing.id, created: false };
    try {
      const channel = await this.prisma.chatChannel.create({
        data: {
          kind: 'DIRECT',
          name: 'Direct message',
          dmKey,
          members: { create: [{ userId: actor.id }, { userId: otherUserId }] },
        },
        select: { id: true },
      });
      return { channelId: channel.id, created: true };
    } catch (e) {
      // Both people opened the chat at the same moment: the other request won; use its channel.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const winner = await this.prisma.chatChannel.findUnique({ where: { dmKey }, select: { id: true } });
        if (winner) return { channelId: winner.id, created: false };
      }
      throw e;
    }
  }

  /** Ids of the two people in a direct chat (to subscribe their sockets). */
  async memberIds(channelId: string): Promise<string[]> {
    const rows = await this.prisma.chatMember.findMany({ where: { channelId }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  async searchPeople(userId: string, query: string): Promise<{ id: string; name: string; role: Role | null; avatarUrl: string | null }[]> {
    await this.actor(userId);
    const q = query.trim().replace(/\s+/g, ' ');
    if (q.length < 2) return [];
    const words = q.split(' ').slice(0, 3);
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        // Same accounts that may use chat: approved or waiting for approval (suspended / unfinished sign-ups are hidden).
        status: { in: ['ACTIVE', 'PENDING_APPROVAL'] },
        role: { not: null },
        AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }] })),
      },
      select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 10,
    });
    return users.map((u) => ({ id: u.id, name: fullName(u), role: u.role, avatarUrl: publicFileUrl(u.avatarKey) }));
  }

  async block(userId: string, targetId: string): Promise<void> {
    await this.actor(userId);
    if (targetId === userId) throw new BadRequestException('You cannot block yourself.');
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw new NotFoundException('Person not found.');
    // One block for the whole app: it also ends any follow (or request) between the two runners.
    await this.prisma.$transaction([
      this.prisma.chatBlock.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
        create: { blockerId: userId, blockedId: targetId },
        update: {},
      }),
      this.prisma.runnerFollow.deleteMany({
        where: { OR: [{ followerId: userId, followingId: targetId }, { followerId: targetId, followingId: userId }] },
      }),
    ]);
  }

  /** People I have blocked, newest first (so they can be unblocked). */
  async blockedPeople(userId: string): Promise<{ id: string; name: string; avatarUrl: string | null }[]> {
    await this.actor(userId);
    const rows = await this.prisma.chatBlock.findMany({
      where: { blockerId: userId },
      orderBy: { createdAt: 'desc' },
      select: { blocked: { select: { id: true, firstName: true, lastName: true, avatarKey: true } } },
    });
    return rows.map((r) => ({ id: r.blocked.id, name: fullName(r.blocked), avatarUrl: publicFileUrl(r.blocked.avatarKey) }));
  }

  async unblock(userId: string, targetId: string): Promise<void> {
    await this.actor(userId);
    await this.prisma.chatBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
  }

  /** The author, a staff member or the community owner or an admin removes a message (kept in the database, hidden from readers). */
  async remove(userId: string, messageId: string): Promise<{ channelId: string; messageId: string }> {
    const actor = await this.actor(userId);
    const message = await this.prisma.chatMessage.findUnique({ where: { id: messageId }, select: { id: true, channelId: true, senderId: true, deletedAt: true } });
    if (!message) throw new NotFoundException('Message not found.');
    const channel = await this.readableChannel(actor, message.channelId);
    // Authors, staff, and the owner or an admin of a community (moderating their own group chat).
    const ownsCommunity = channel.kind === 'COMMUNITY' && ((await this.communityInfo([channel], userId)).get(channel.id)?.manager ?? false);
    if (message.senderId !== userId && !isStaff(actor.role) && !ownsCommunity) throw new ForbiddenException('You can only remove your own messages.');
    if (!message.deletedAt) {
      await this.prisma.chatMessage.update({ where: { id: messageId }, data: { deletedAt: new Date(), deletedById: userId } });
    }
    return { channelId: message.channelId, messageId };
  }
}
