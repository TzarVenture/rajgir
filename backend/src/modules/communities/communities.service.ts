import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { canUseChat } from '../chat/chat.rules';
import { publicFileUrl } from '../storage/public-url';
import type { CreateCommunityDto, UpdateCommunityDto } from './dto/community.dto';

/** One live signal for every community change; pages simply reload their data when they get it. */
export const COMMUNITY_UPDATE = 'community:update';

export interface MemberView {
  id: string;
  name: string;
  role: Role | null;
  isOwner: boolean;
  joinedAt: string;
  avatarUrl: string | null;
}

export type MyStatus = 'OWNER' | 'MEMBER' | 'PENDING' | 'REJECTED' | 'NONE';

export interface CommunityView {
  id: string;
  name: string;
  description: string;
  city: string;
  focus: string | null;
  clubName: string;
  memberCount: number;
  myStatus: MyStatus;
  /** Only for the owner and members; never sent to anyone else. */
  channelId: string | null;
}

export interface JoinRequestView {
  id: string;
  note: string | null;
  createdAt: string;
  person: { id: string; name: string; role: Role | null; avatarUrl: string | null };
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
/** The chat channel description column is shorter than the community one. */
const channelDescription = (text: string) => (text.length > 200 ? `${text.slice(0, 197)}...` : text);

/**
 * Club communities. A Team Captain creates one community (with its group chat); anyone signed in can browse and ask
 * to join; the captain approves or rejects. Membership rows double as chat membership, so the group chat is open to
 * members only.
 */
@Injectable()
export class CommunitiesService {
  private readonly logger = new Logger(CommunitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
  ) {}

  /** The signed-in person, when their account may use chat and communities. */
  private async actor(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true } });
    if (!user || !canUseChat(user)) throw new ForbiddenException('Communities are not available for this account.');
    return user;
  }

  async create(userId: string, dto: CreateCommunityDto): Promise<CommunityView> {
    await this.actor(userId);
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, teamProfile: { select: { teamName: true } } },
    });
    if (!owner || owner.role !== Role.TEAM_CAPTAIN || !owner.teamProfile) {
      throw new ForbiddenException('Only a team captain with a club profile can create a community.');
    }
    if (await this.prisma.community.findUnique({ where: { ownerId: userId }, select: { id: true } })) {
      throw new ConflictException('You already have a community.');
    }

    // The club's existing members: everyone the captain has added.
    const managed = await this.prisma.user.findMany({ where: { registeredByUserId: userId }, select: { id: true } });
    const memberIds = [...new Set(managed.map((m) => m.id).filter((id) => id !== userId))];

    let created: { communityId: string; channelId: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const community = await tx.community.create({
          data: { ownerId: userId, name: dto.name, description: dto.description, city: dto.city, focus: dto.focus || null, clubName: owner.teamProfile!.teamName },
          select: { id: true },
        });
        await tx.communityMember.createMany({
          data: [{ communityId: community.id, userId, role: 'OWNER' as const }, ...memberIds.map((id) => ({ communityId: community.id, userId: id, role: 'MEMBER' as const }))],
        });
        const channel = await tx.chatChannel.create({
          // Group channels must have a slug (chat_channels_kind_shape_chk); it also keeps the channel tied to its community.
          data: { kind: 'COMMUNITY', slug: `community-${community.id}`, name: dto.name, description: channelDescription(dto.description), communityId: community.id },
          select: { id: true },
        });
        await tx.chatMember.createMany({ data: [userId, ...memberIds].map((id) => ({ channelId: channel.id, userId: id })), skipDuplicates: true });
        return { communityId: community.id, channelId: channel.id };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You already have a community.');
      throw e;
    }

    await this.gateway.subscribe([userId, ...memberIds], created.channelId);
    return this.viewOne(userId, created.communityId);
  }

  private async viewOne(userId: string, communityId: string): Promise<CommunityView> {
    const [view] = await this.views(userId, { id: communityId });
    if (!view) throw new NotFoundException('Community not found.');
    return view;
  }

  /** Community cards with the caller's own relationship to each. Chat channel ids only for members. */
  private async views(userId: string, where: Prisma.CommunityWhereInput): Promise<CommunityView[]> {
    const rows = await this.prisma.community.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true, name: true, description: true, city: true, focus: true, clubName: true, ownerId: true,
        channel: { select: { id: true } },
        _count: { select: { members: true } },
      },
    });
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [memberships, requests] = await Promise.all([
      this.prisma.communityMember.findMany({ where: { userId, communityId: { in: ids } }, select: { communityId: true, role: true } }),
      this.prisma.communityJoinRequest.findMany({ where: { userId, communityId: { in: ids } }, select: { communityId: true, status: true } }),
    ]);
    const memberOf = new Map(memberships.map((m) => [m.communityId, m.role]));
    const requestOf = new Map(requests.map((r) => [r.communityId, r.status]));
    return rows.map((r): CommunityView => {
      const role = memberOf.get(r.id);
      const req = requestOf.get(r.id);
      const myStatus: MyStatus = role === 'OWNER' ? 'OWNER' : role ? 'MEMBER' : req === 'PENDING' ? 'PENDING' : req === 'REJECTED' ? 'REJECTED' : 'NONE';
      return {
        id: r.id, name: r.name, description: r.description, city: r.city, focus: r.focus, clubName: r.clubName,
        memberCount: r._count.members, myStatus,
        channelId: role ? (r.channel?.id ?? null) : null,
      };
    });
  }

  /** Browse every community (basic info only). */
  async list(userId: string, q?: string): Promise<CommunityView[]> {
    await this.actor(userId);
    const term = q?.trim();
    const where: Prisma.CommunityWhereInput = term
      ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { clubName: { contains: term, mode: 'insensitive' } }, { city: { contains: term, mode: 'insensitive' } }] }
      : {};
    return this.views(userId, where);
  }

  /** The communities I own or belong to. */
  async mine(userId: string): Promise<(CommunityView & { pendingRequests: number })[]> {
    await this.actor(userId);
    const list = await this.views(userId, { members: { some: { userId } } });
    const owned = list.filter((c) => c.myStatus === 'OWNER').map((c) => c.id);
    const pending = owned.length
      ? await this.prisma.communityJoinRequest.groupBy({ by: ['communityId'], where: { communityId: { in: owned }, status: 'PENDING' }, _count: { _all: true } })
      : [];
    const pendingOf = new Map(pending.map((p) => [p.communityId, p._count._all]));
    return list.map((c) => ({ ...c, pendingRequests: pendingOf.get(c.id) ?? 0 }));
  }

  async requestJoin(userId: string, communityId: string, note?: string): Promise<{ status: 'PENDING' }> {
    await this.actor(userId);
    const community = await this.prisma.community.findUnique({ where: { id: communityId }, select: { id: true, ownerId: true } });
    if (!community) throw new NotFoundException('Community not found.');
    const member = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { userId: true } });
    if (member) throw new ConflictException('You are already in this community.');

    const existing = await this.prisma.communityJoinRequest.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { id: true, status: true } });
    if (existing?.status === 'PENDING') throw new ConflictException('You already asked to join. Waiting for the club to respond.');
    try {
      if (existing) {
        // Rejected earlier (or approved and later removed): ask again.
        await this.prisma.communityJoinRequest.update({ where: { id: existing.id }, data: { status: 'PENDING', note: note || null, decidedAt: null, createdAt: new Date() } });
      } else {
        await this.prisma.communityJoinRequest.create({ data: { communityId, userId, note: note || null } });
      }
    } catch (e) {
      // Two taps at once: the second loses the unique key race.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You already asked to join. Waiting for the club to respond.');
      throw e;
    }
    this.gateway.notifyUser(community.ownerId, COMMUNITY_UPDATE, { communityId });
    return { status: 'PENDING' };
  }

  private async ownedCommunity(userId: string, communityId: string) {
    const community = await this.prisma.community.findUnique({ where: { id: communityId }, select: { id: true, ownerId: true, channel: { select: { id: true } } } });
    // Not the owner: do not reveal who owns it.
    if (!community || community.ownerId !== userId) throw new NotFoundException('Community not found.');
    return { id: community.id, ownerId: community.ownerId, channelId: community.channel?.id ?? null };
  }

  /** Takes one person out of the community and its group chat, and lets their open pages know. */
  private async removeMemberRows(communityId: string, channelId: string | null, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.communityMember.deleteMany({ where: { communityId, userId } });
      if (channelId) await tx.chatMember.deleteMany({ where: { channelId, userId } });
      // Forget the old request so the person can ask again later.
      await tx.communityJoinRequest.deleteMany({ where: { communityId, userId } });
    });
    if (channelId) await this.gateway.unsubscribe([userId], channelId);
    this.gateway.notifyUser(userId, COMMUNITY_UPDATE, { communityId });
  }

  /** Everyone in the community, for the owner's Members list. */
  async members(userId: string, communityId: string): Promise<MemberView[]> {
    await this.actor(userId);
    await this.ownedCommunity(userId, communityId);
    const rows = await this.prisma.communityMember.findMany({
      where: { communityId },
      orderBy: { joinedAt: 'asc' },
      take: 500,
      select: { role: true, joinedAt: true, user: { select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true } } },
    });
    return rows.map((m) => ({ id: m.user.id, name: fullName(m.user), role: m.user.role, isOwner: m.role === 'OWNER', joinedAt: m.joinedAt.toISOString(), avatarUrl: publicFileUrl(m.user.avatarKey) }));
  }

  /** A member leaves. The owner cannot; they delete the community instead. */
  async leave(userId: string, communityId: string): Promise<{ left: true }> {
    await this.actor(userId);
    const community = await this.prisma.community.findUnique({ where: { id: communityId }, select: { id: true, ownerId: true, channel: { select: { id: true } } } });
    const member = community
      ? await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { userId: true } })
      : null;
    if (!community || !member) throw new NotFoundException('You are not in this community.');
    if (community.ownerId === userId) throw new BadRequestException('You own this community. Delete it instead of leaving.');
    await this.removeMemberRows(communityId, community.channel?.id ?? null, userId);
    this.gateway.notifyUser(community.ownerId, COMMUNITY_UPDATE, { communityId });
    return { left: true };
  }

  /** Owner removes a member. */
  async removeMember(userId: string, communityId: string, memberId: string): Promise<{ removed: true }> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    if (memberId === userId) throw new BadRequestException('You own this community. Delete it instead.');
    const member = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId: memberId } }, select: { userId: true } });
    if (!member) throw new NotFoundException('That person is not in this community.');
    await this.removeMemberRows(communityId, community.channelId, memberId);
    return { removed: true };
  }

  /** Owner edits the community; the group chat keeps the same name and description. */
  async update(userId: string, communityId: string, dto: UpdateCommunityDto): Promise<CommunityView> {
    await this.actor(userId);
    await this.ownedCommunity(userId, communityId);
    const data: Prisma.CommunityUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.focus !== undefined) data.focus = dto.focus || null;
    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to change.');

    await this.prisma.$transaction(async (tx) => {
      await tx.community.update({ where: { id: communityId }, data });
      const channelData: Prisma.ChatChannelUpdateInput = {};
      if (dto.name !== undefined) channelData.name = dto.name;
      if (dto.description !== undefined) channelData.description = channelDescription(dto.description);
      if (Object.keys(channelData).length) await tx.chatChannel.update({ where: { communityId }, data: channelData });
    });
    await this.notifyMembers(communityId);
    return this.viewOne(userId, communityId);
  }

  /** Owner deletes the community, its group chat and all its messages. They may then create a new one. */
  async remove(userId: string, communityId: string): Promise<{ deleted: true }> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    const memberIds = await this.memberIds(communityId);
    await this.prisma.community.delete({ where: { id: communityId } }); // channel, messages, members and requests cascade
    for (const id of memberIds) {
      if (community.channelId) await this.gateway.unsubscribe([id], community.channelId);
      this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
    }
    return { deleted: true };
  }

  private async memberIds(communityId: string): Promise<string[]> {
    const rows = await this.prisma.communityMember.findMany({ where: { communityId }, select: { userId: true }, take: 1000 });
    return rows.map((r) => r.userId);
  }

  private async notifyMembers(communityId: string): Promise<void> {
    for (const id of await this.memberIds(communityId)) this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
  }

  /** Open requests for the owner's community, oldest first. */
  async listRequests(userId: string, communityId: string): Promise<JoinRequestView[]> {
    await this.actor(userId);
    await this.ownedCommunity(userId, communityId);
    const rows = await this.prisma.communityJoinRequest.findMany({
      where: { communityId, status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: { id: true, note: true, createdAt: true, user: { select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true } } },
    });
    return rows.map((r) => ({ id: r.id, note: r.note, createdAt: r.createdAt.toISOString(), person: { id: r.user.id, name: fullName(r.user), role: r.user.role, avatarUrl: publicFileUrl(r.user.avatarKey) } }));
  }

  /** Approve or reject. Approving adds the person to the community and its group chat straight away. */
  async decide(userId: string, requestId: string, approve: boolean): Promise<{ status: 'APPROVED' | 'REJECTED' }> {
    await this.actor(userId);
    const request = await this.prisma.communityJoinRequest.findUnique({
      where: { id: requestId },
      select: { id: true, status: true, userId: true, communityId: true, community: { select: { ownerId: true, channel: { select: { id: true } } } } },
    });
    if (!request || request.community.ownerId !== userId) throw new NotFoundException('Request not found.');
    if (request.status !== 'PENDING') throw new ConflictException('This request was already answered.');
    const channelId = request.community.channel?.id;
    if (approve && !channelId) throw new BadRequestException('This community has no chat yet.');

    await this.prisma.$transaction(async (tx) => {
      // Only a still-open request can be answered, so approve and reject sent at once cannot both win.
      const claimed = await tx.communityJoinRequest.updateMany({
        where: { id: request.id, status: 'PENDING' },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedAt: new Date() },
      });
      if (claimed.count === 0) throw new ConflictException('This request was already answered.');
      if (approve && channelId) {
        await tx.communityMember.createMany({ data: [{ communityId: request.communityId, userId: request.userId, role: 'MEMBER' as const }], skipDuplicates: true });
        await tx.chatMember.createMany({ data: [{ channelId, userId: request.userId }], skipDuplicates: true });
      }
    });
    if (approve && channelId) await this.gateway.subscribe([request.userId], channelId);
    this.gateway.notifyUser(request.userId, COMMUNITY_UPDATE, { communityId: request.communityId });
    return { status: approve ? 'APPROVED' : 'REJECTED' };
  }

  /**
   * Called after a captain adds runners: they join the captain's community (if there is one) and its chat.
   * Never throws: adding runners must not fail because of the community.
   */
  async addClubMembers(ownerId: string, userIds: string[]): Promise<void> {
    try {
      if (userIds.length === 0) return;
      const community = await this.prisma.community.findUnique({ where: { ownerId }, select: { id: true, channel: { select: { id: true } } } });
      const channelId = community?.channel?.id;
      if (!community || !channelId) return;
      await this.prisma.$transaction(async (tx) => {
        await tx.communityMember.createMany({ data: userIds.map((id) => ({ communityId: community.id, userId: id, role: 'MEMBER' as const })), skipDuplicates: true });
        await tx.chatMember.createMany({ data: userIds.map((id) => ({ channelId, userId: id })), skipDuplicates: true });
      });
      await this.gateway.subscribe(userIds, channelId);
    } catch (e) {
      this.logger.warn(`Could not add club members to the community: ${(e as Error).message}`);
    }
  }
}
