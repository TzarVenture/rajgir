import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { canUseChat } from '../chat/chat.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { publicFileUrl } from '../storage/public-url';
import {
  DEFAULT_COMMUNITIES_PER_OWNER,
  DEFAULT_COMMUNITY_LIMIT,
  MAX_COMMUNITIES_PER_OWNER,
  MAX_COMMUNITY_LIMIT,
  type AdminCommunitiesQueryDto,
  type CommunityGroundDto,
  type CommunityVisibilityValue,
  type CreateCommunityDto,
  type UpdateCommunityDto,
} from './dto/community.dto';

export interface EligibleRunnerView {
  id: string;
  name: string;
  email: string;
  registrationNumber: string | null;
  distance: string | null;
  avatarUrl: string | null;
}

/** One live signal for every community change; pages simply reload their data when they get it. */
export const COMMUNITY_UPDATE = 'community:update';

/** Communities per page in Discover and in the admin list. */
export const COMMUNITY_PAGE_SIZE = 24;

/** Organisations that can own a community. */
export const COMMUNITY_OWNER_ROLES: Role[] = [Role.TEAM_CAPTAIN, Role.SCHOOL_COORDINATOR, Role.CORPORATE_MANAGER];

export type CommunityRoleValue = 'OWNER' | 'ADMIN' | 'MEMBER';

export interface MemberView {
  id: string;
  name: string;
  /** Their account role (runner, team captain...). */
  role: Role | null;
  /** Their role in this community. */
  memberRole: CommunityRoleValue;
  isOwner: boolean;
  joinedAt: string;
  avatarUrl: string | null;
}

export type MyStatus = 'OWNER' | 'MEMBER' | 'PENDING' | 'REJECTED' | 'NONE';

export interface LimitAppealView {
  status: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  requested: number | null;
  reason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
}

/** The place where the community runs. */
export interface CommunityGroundView {
  id: string;
  name: string;
  area: string | null;
  mapUrl: string | null;
  schedule: string | null;
  meetingNote: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
}

export interface CommunityView {
  id: string;
  name: string;
  description: string;
  city: string;
  focus: string | null;
  clubName: string;
  /** Where the group runs. Null for communities created before grounds existed, until the owner adds one. */
  ground: CommunityGroundView | null;
  visibility: CommunityVisibilityValue;
  memberCount: number;
  maxMembers: number;
  isFull: boolean;
  /** Frozen by the organisers: no joins, read-only chat. */
  frozen: boolean;
  myStatus: MyStatus;
  /** My role inside the community (admins are MEMBER in myStatus, ADMIN here). Null when I am not in it. */
  myRole: CommunityRoleValue | null;
  /** "Send messages: only admins". */
  adminsOnlyPost: boolean;
  createdAt: string;
  /** Only for the owner and members; never sent to anyone else. */
  channelId: string | null;
  /** Owner only. */
  frozenReason: string | null;
  /** Owner only. */
  limitAppeal: LimitAppealView | null;
}

/** The group info page: the card plus who runs it and, for the owner and admins, open requests. */
export interface CommunityDetailView extends CommunityView {
  ownerName: string;
  adminCount: number;
  /** Owner and admins only (0 for everyone else). */
  pendingRequests: number;
}

export interface CreatedCommunityView extends CommunityView {
  /** Roster runners added at creation (the owner not counted). */
  added: number;
}

export interface QuotaAppealView {
  status: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  requested: number | null;
  reason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  /** The organisers' note on the last decision. */
  note: string | null;
}

/** How many communities an organiser may own, how many they have, and their appeal for more. */
export interface CommunityQuotaView {
  max: number;
  used: number;
  remaining: number;
  appeal: QuotaAppealView;
}

export interface AdminQuotaAppealView {
  userId: string;
  organisation: string;
  owner: { id: string; name: string; email: string; role: Role | null };
  max: number;
  used: number;
  appeal: QuotaAppealView;
}

export interface JoinRequestView {
  id: string;
  note: string | null;
  createdAt: string;
  person: { id: string; name: string; role: Role | null; avatarUrl: string | null };
}

export interface AdminCommunityView {
  id: string;
  name: string;
  clubName: string;
  city: string;
  /** Name of the ground where it runs, if one was added. */
  groundName: string | null;
  visibility: CommunityVisibilityValue;
  memberCount: number;
  maxMembers: number;
  owner: { id: string; name: string; email: string; role: Role | null };
  frozenAt: string | null;
  frozenReason: string | null;
  deletedAt: string | null;
  limitAppeal: LimitAppealView;
  createdAt: string;
}

export interface CommunityAdminActor {
  id: string;
  email: string | null;
  role: Role | null;
}

type Tx = Prisma.TransactionClient;

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
/** The chat channel description column is shorter than the community one. */
const channelDescription = (text: string) => (text.length > 200 ? `${text.slice(0, 197)}...` : text);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Where notifications about a community point. */
/** Where notifications point: the community's page for members, the management panel in the dashboard for its owner and admins. */
const communityHref = (id: string) => `/community/${id}`;
const manageHref = (id?: string, tab?: 'requests' | 'members' | 'settings') => `/dashboard/communities${id ? `/${id}` : ''}${tab ? `?tab=${tab}` : ''}`;
const fullMessage = (max: number) => `This community is full (${max} members). The owner can remove members or ask the organisers for a higher limit.`;

/** Live = not deleted. Every lookup below goes through this, so a deleted community behaves as gone. */
const LIVE = { deletedAt: null } as const;

/** The columns of a community's ground, blanks saved as null. */
const groundData = (g: CommunityGroundDto) => ({
  name: g.name,
  area: g.area || null,
  mapUrl: g.mapUrl || null,
  schedule: g.schedule || null,
  meetingNote: g.meetingNote || null,
  // Left out means "keep what is there"; null clears the point.
  ...(g.latitude === undefined ? {} : { latitude: g.latitude }),
  ...(g.longitude === undefined ? {} : { longitude: g.longitude }),
  ...(g.radiusM === undefined || g.radiusM === null ? {} : { radiusM: g.radiusM }),
});

/** A point needs both numbers. */
const assertPoint = (g?: CommunityGroundDto) => {
  if (g && (g.latitude == null) !== (g.longitude == null)) throw new BadRequestException('Give both the latitude and the longitude of the ground.');
};

/** Search matches a community by its name, club, city, or its ground's name or area. */
const searchWhere = (term: string): Prisma.CommunityWhereInput => ({
  OR: [
    { name: { contains: term, mode: 'insensitive' } },
    { clubName: { contains: term, mode: 'insensitive' } },
    { city: { contains: term, mode: 'insensitive' } },
    { ground: { is: { OR: [{ name: { contains: term, mode: 'insensitive' } }, { area: { contains: term, mode: 'insensitive' } }] } } },
  ],
});

const cardSelect = {
  id: true, name: true, description: true, city: true, focus: true, clubName: true, ownerId: true,
  visibility: true, maxMembers: true, adminsOnlyPost: true, frozenAt: true, frozenReason: true, createdAt: true,
  limitAppealStatus: true, limitAppealRequested: true, limitAppealReason: true, limitAppealSubmittedAt: true, limitAppealDecidedAt: true,
  channel: { select: { id: true } },
  ground: { select: { id: true, name: true, area: true, mapUrl: true, schedule: true, meetingNote: true, latitude: true, longitude: true, radiusM: true } },
  _count: { select: { members: true } },
} satisfies Prisma.CommunitySelect;

type CardRow = Prisma.CommunityGetPayload<{ select: typeof cardSelect }>;

const appealOf = (r: Pick<CardRow, 'limitAppealStatus' | 'limitAppealRequested' | 'limitAppealReason' | 'limitAppealSubmittedAt' | 'limitAppealDecidedAt'>): LimitAppealView => ({
  status: r.limitAppealStatus,
  requested: r.limitAppealRequested,
  reason: r.limitAppealReason,
  submittedAt: r.limitAppealSubmittedAt?.toISOString() ?? null,
  decidedAt: r.limitAppealDecidedAt?.toISOString() ?? null,
});

const quotaAppealOf = (
  r: { appealStatus: LimitAppealView['status']; appealRequested: number | null; appealReason: string | null; appealSubmittedAt: Date | null; appealDecidedAt: Date | null; appealDecisionNote: string | null } | null,
): QuotaAppealView => ({
  status: r?.appealStatus ?? 'NONE',
  requested: r?.appealRequested ?? null,
  reason: r?.appealReason ?? null,
  submittedAt: r?.appealSubmittedAt?.toISOString() ?? null,
  decidedAt: r?.appealDecidedAt?.toISOString() ?? null,
  note: r?.appealDecisionNote ?? null,
});

/**
 * Communities for team captains, school coordinators and corporate managers: up to 5 live communities each
 * (more when an admin approves an appeal), each with a group chat. Membership rows double as chat membership, so the group chat is open to members only.
 *
 * - Seats: every way in (creation with picked roster runners, the owner adding runners, approving a request)
 *   goes through takeSeats, which locks the community row and counts members, so the limit holds under
 *   concurrent requests. 100 seats by default (the owner included); an admin raises it by approving an appeal.
 * - Visibility: PUBLIC is listed in Discover and takes join requests; PRIVATE is invisible to non-members and
 *   only the owner adds their own registered runners.
 * - Admin: freeze (no joins, read-only chat) and delete. Deleting (owner or admin) is a soft delete: the chat is
 *   archived and closed to everyone, messages stay for moderation, and it no longer counts towards the owner's limit.
 * - Members are never added behind the owner's back: the owner picks runners from their own roster. A private
 *   community must start with at least one of them, since nobody else can ask to join it.
 */
@Injectable()
export class CommunitiesService {
  private readonly logger = new Logger(CommunitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** The signed-in person, when their account may use chat and communities. */
  async actor(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true } });
    if (!user || !canUseChat(user)) throw new ForbiddenException('Communities are not available for this account.');
    return user;
  }

  /**
   * Locks the community row (SELECT ... FOR UPDATE) and returns how many seats are free. Must run inside the
   * transaction that inserts the members, so two approvals for the last seat cannot both succeed.
   */
  private async takeSeats(tx: Tx, communityId: string): Promise<{ maxMembers: number; used: number; free: number }> {
    const rows = await tx.$queryRaw<Array<{ max_members: number; frozen_at: Date | null; deleted_at: Date | null }>>`
      SELECT max_members, frozen_at, deleted_at FROM communities WHERE id = ${communityId}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row || row.deleted_at) throw new NotFoundException('Community not found.');
    if (row.frozen_at) throw new ForbiddenException('This community has been frozen by the organisers.');
    const used = await tx.communityMember.count({ where: { communityId } });
    return { maxMembers: row.max_members, used, free: Math.max(row.max_members - used, 0) };
  }

  /** Who may create a community, and under which organisation name. */
  private async ownerOrganisation(userId: string): Promise<string> {
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        teamProfile: { select: { teamName: true } },
        schoolProfile: { select: { schoolName: true, status: true } },
        corporateProfile: { select: { companyName: true, status: true } },
      },
    });
    if (owner?.role === Role.TEAM_CAPTAIN && owner.teamProfile) return owner.teamProfile.teamName;
    // Schools and companies are reviewed by the organisers first; an unapproved organisation cannot gather members.
    if (owner?.role === Role.SCHOOL_COORDINATOR && owner.schoolProfile) {
      if (owner.schoolProfile.status !== 'approved') throw new ForbiddenException('Your school registration must be approved before you can start a community.');
      return owner.schoolProfile.schoolName;
    }
    if (owner?.role === Role.CORPORATE_MANAGER && owner.corporateProfile) {
      if (owner.corporateProfile.status !== 'approved') throw new ForbiddenException('Your company registration must be approved before you can start a community.');
      return owner.corporateProfile.companyName;
    }
    throw new ForbiddenException('Only a team captain, school coordinator, or corporate manager with a profile can create a community.');
  }

  /** Registered runners this organiser manages who can be members (active or awaiting approval), by name. */
  private async managedRunners(ownerId: string): Promise<EligibleRunnerView[]> {
    const rows = await this.prisma.user.findMany({
      where: { registeredByUserId: ownerId, role: Role.RUNNER, status: { in: ['ACTIVE', 'PENDING_APPROVAL'] } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 2000,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        avatarKey: true,
        runnerRegistrations: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: { registrationNumber: true, raceCategory: { select: { distance: true } } },
        },
      },
    });
    return rows
      .filter((u) => u.id !== ownerId)
      .map((u) => ({
        id: u.id,
        name: fullName(u),
        email: u.email,
        avatarUrl: publicFileUrl(u.avatarKey),
        registrationNumber: u.runnerRegistrations[0]?.registrationNumber ?? null,
        distance: u.runnerRegistrations[0]?.raceCategory?.distance ?? null,
      }));
  }

  /** Of the given ids, the ones this organiser may add (their own active runners). Throws when any is not theirs. */
  private async ownRunnerIds(ownerId: string, ids: string[]): Promise<string[]> {
    const wanted = [...new Set(ids.filter((id) => id && id !== ownerId))];
    if (wanted.length === 0) return [];
    const rows = await this.prisma.user.findMany({
      where: { id: { in: wanted }, registeredByUserId: ownerId, role: Role.RUNNER, status: { in: ['ACTIVE', 'PENDING_APPROVAL'] } },
      select: { id: true },
    });
    if (rows.length !== wanted.length) throw new ForbiddenException('You can only add runners registered under your own organisation.');
    return wanted;
  }

  /** Team captains, school coordinators and corporate managers only. */
  private async organiser(userId: string) {
    const user = await this.actor(userId);
    if (!user.role || !COMMUNITY_OWNER_ROLES.includes(user.role)) throw new ForbiddenException('Only a team, school or company account can own communities.');
    return user;
  }

  /** Organiser: their whole roster, for the runner picker when creating a community. */
  async roster(userId: string): Promise<EligibleRunnerView[]> {
    await this.organiser(userId);
    return this.managedRunners(userId);
  }

  async create(userId: string, dto: CreateCommunityDto): Promise<CreatedCommunityView> {
    await this.organiser(userId);
    const orgName = await this.ownerOrganisation(userId);
    const visibility = dto.visibility ?? 'PUBLIC';
    assertPoint(dto.ground);

    // Members are the owner's picks from their own roster. A private community takes no join requests, so it
    // must start with at least one of the organisation's runners.
    const memberIds = await this.ownRunnerIds(userId, dto.memberIds ?? []);
    if (visibility === 'PRIVATE' && memberIds.length === 0) {
      throw new BadRequestException('A private community needs at least one of your registered runners. Pick them from your roster.');
    }
    if (memberIds.length > DEFAULT_COMMUNITY_LIMIT - 1) {
      throw new BadRequestException(`A new community holds ${DEFAULT_COMMUNITY_LIMIT} members, you included: select at most ${DEFAULT_COMMUNITY_LIMIT - 1} runners.`);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      // Lock the owner's row so two creates at once cannot both slip under the limit.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const [used, quota] = await Promise.all([
        tx.community.count({ where: { ownerId: userId, ...LIVE } }),
        tx.communityOwnerQuota.findUnique({ where: { userId }, select: { maxCommunities: true } }),
      ]);
      const max = quota?.maxCommunities ?? DEFAULT_COMMUNITIES_PER_OWNER;
      if (used >= max) {
        throw new ConflictException(`You can own up to ${plural(max, 'community', 'communities')}. Delete one, or ask the organisers for a higher limit on the Create community page.`);
      }
      const community = await tx.community.create({
        data: {
          ownerId: userId, name: dto.name, description: dto.description, city: dto.city, focus: dto.focus || null, clubName: orgName,
          visibility, adminsOnlyPost: dto.adminsOnlyPost ?? false, maxMembers: DEFAULT_COMMUNITY_LIMIT,
        },
        select: { id: true },
      });
      if (dto.ground) await tx.communityGround.create({ data: { communityId: community.id, ...groundData(dto.ground) } });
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

    await this.gateway.subscribe([userId, ...memberIds], created.channelId);
    if (memberIds.length > 0) {
      await this.notifications?.notifyUsers({
        userIds: memberIds,
        category: 'APPROVAL',
        title: 'Added to community',
        message: `${orgName} added you to its community ${dto.name} and its group chat.`,
        href: communityHref(created.communityId),
      });
    }
    return { ...(await this.viewOne(userId, created.communityId)), added: memberIds.length };
  }

  private async viewOne(userId: string, communityId: string): Promise<CommunityView> {
    const [view] = await this.views(userId, { id: communityId, ...LIVE });
    if (!view) throw new NotFoundException('Community not found.');
    return view;
  }

  /** Community cards with the caller's own relationship to each. Chat channel ids only for members. */
  private async views(userId: string, where: Prisma.CommunityWhereInput, page = 1, take = COMMUNITY_PAGE_SIZE): Promise<CommunityView[]> {
    const rows = await this.prisma.community.findMany({
      where: { ...where, ...LIVE },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * take,
      take,
      select: cardSelect,
    });
    return this.toViews(userId, rows);
  }

  private async toViews(userId: string, rows: CardRow[]): Promise<CommunityView[]> {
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
      const owner = myStatus === 'OWNER';
      return {
        id: r.id, name: r.name, description: r.description, city: r.city, focus: r.focus, clubName: r.clubName,
        ground: r.ground,
        visibility: r.visibility,
        myRole: role ?? null,
        adminsOnlyPost: r.adminsOnlyPost,
        createdAt: r.createdAt.toISOString(),
        memberCount: r._count.members,
        maxMembers: r.maxMembers,
        isFull: r._count.members >= r.maxMembers,
        frozen: r.frozenAt !== null,
        myStatus,
        channelId: role ? (r.channel?.id ?? null) : null,
        frozenReason: owner ? r.frozenReason : null,
        limitAppeal: owner ? appealOf(r) : null,
      };
    });
  }

  /**
   * Discover: public communities that are not frozen, plus any I belong to. Private communities are never shown
   * to non-members. One page at a time; `hasMore` says whether another page exists.
   */
  async list(userId: string, q?: string, page = 1): Promise<{ communities: CommunityView[]; page: number; hasMore: boolean }> {
    await this.actor(userId);
    const term = q?.trim();
    const where: Prisma.CommunityWhereInput = {
      AND: [
        { OR: [{ visibility: 'PUBLIC', frozenAt: null }, { members: { some: { userId } } }] },
        ...(term ? [searchWhere(term)] : []),
      ],
    };
    const current = Math.max(page, 1);
    const views = await this.views(userId, where, current, COMMUNITY_PAGE_SIZE + 1);
    return { communities: views.slice(0, COMMUNITY_PAGE_SIZE), page: current, hasMore: views.length > COMMUNITY_PAGE_SIZE };
  }

  /** The communities I own or belong to. */
  async mine(userId: string): Promise<(CommunityView & { pendingRequests: number })[]> {
    await this.actor(userId);
    const list = await this.views(userId, { members: { some: { userId } } }, 1, 50);
    const owned = list.filter((c) => c.myRole === 'OWNER' || c.myRole === 'ADMIN').map((c) => c.id);
    const pending = owned.length
      ? await this.prisma.communityJoinRequest.groupBy({ by: ['communityId'], where: { communityId: { in: owned }, status: 'PENDING' }, _count: { _all: true } })
      : [];
    const pendingOf = new Map(pending.map((p) => [p.communityId, p._count._all]));
    return list.map((c) => ({ ...c, pendingRequests: pendingOf.get(c.id) ?? 0 }));
  }

  /**
   * The group info page. Members see everything; anyone signed in may see a public, active community (to ask to
   * join). A private or frozen community is answered as not found for non-members.
   */
  async detail(userId: string, communityId: string): Promise<CommunityDetailView> {
    await this.actor(userId);
    const [view] = await this.views(userId, { id: communityId });
    if (!view || (view.myRole === null && (view.visibility === 'PRIVATE' || view.frozen))) throw new NotFoundException('Community not found.');
    const manager = view.myRole === 'OWNER' || view.myRole === 'ADMIN';
    const [owner, adminCount, pendingRequests] = await Promise.all([
      this.prisma.community.findUnique({ where: { id: communityId }, select: { owner: { select: { firstName: true, lastName: true } } } }),
      this.prisma.communityMember.count({ where: { communityId, role: 'ADMIN' } }),
      manager ? this.prisma.communityJoinRequest.count({ where: { communityId, status: 'PENDING' } }) : Promise.resolve(0),
    ]);
    return { ...view, ownerName: owner ? fullName(owner.owner) : '', adminCount, pendingRequests };
  }

  /** Ask to join a public community. A rejected person may ask again (no cooldown, by decision). */
  async requestJoin(userId: string, communityId: string, note?: string): Promise<{ status: 'PENDING' }> {
    await this.actor(userId);
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, ...LIVE },
      select: { id: true, ownerId: true, name: true, visibility: true, frozenAt: true, maxMembers: true, _count: { select: { members: true } } },
    });
    const member = community
      ? await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { userId: true } })
      : null;
    // A private community is invisible to outsiders: answer exactly as if it did not exist.
    if (!community || (community.visibility === 'PRIVATE' && !member)) throw new NotFoundException('Community not found.');
    if (member) throw new ConflictException('You are already in this community.');
    if (community.frozenAt) throw new ForbiddenException('This community is not taking new members right now.');
    if (community._count.members >= community.maxMembers) throw new ConflictException(fullMessage(community.maxMembers));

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
    const managers = await this.managerIds(communityId, community.ownerId);
    for (const id of managers) this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
    // The bell too, so an owner or admin who is not on the page right now still sees it.
    await this.notifications?.notifyUsers({
      userIds: managers,
      category: 'APPROVAL',
      title: 'New community join request',
      message: `Someone asked to join ${community.name}. Review it in the community's requests.`,
      href: manageHref(communityId, 'requests'),
    });
    return { status: 'PENDING' };
  }

  /** The owner's live community, or NotFound (never reveals who owns it). */
  private async ownedCommunity(userId: string, communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, ...LIVE },
      select: { id: true, ownerId: true, name: true, visibility: true, frozenAt: true, maxMembers: true, limitAppealStatus: true, channel: { select: { id: true } } },
    });
    if (!community || community.ownerId !== userId) throw new NotFoundException('Community not found.');
    return { ...community, channelId: community.channel?.id ?? null };
  }

  /** The owner and the admins: everyone who answers requests and runs the community. */
  private async managerIds(communityId: string, ownerId: string): Promise<string[]> {
    const admins = await this.prisma.communityMember.findMany({ where: { communityId, role: 'ADMIN' }, select: { userId: true } });
    return [...new Set([ownerId, ...admins.map((a) => a.userId)])];
  }

  /**
   * A live community I run, as owner or admin, with my role. NotFound for everyone else (members included), so it
   * never reveals more than the member view does.
   */
  async managedCommunity(userId: string, communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, ...LIVE },
      select: { id: true, ownerId: true, name: true, visibility: true, adminsOnlyPost: true, frozenAt: true, maxMembers: true, channel: { select: { id: true } } },
    });
    if (!community) throw new NotFoundException('Community not found.');
    const membership = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { role: true } });
    const myRole: CommunityRoleValue | null = community.ownerId === userId ? 'OWNER' : membership?.role === 'ADMIN' ? 'ADMIN' : null;
    if (!myRole) throw new NotFoundException('Community not found.');
    return { ...community, channelId: community.channel?.id ?? null, myRole };
  }

  private assertNotFrozen(community: { frozenAt: Date | null }) {
    if (community.frozenAt) throw new ForbiddenException('This community has been frozen by the organisers. You can still remove members or delete it.');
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

  /** Everyone in the community. Any member can see the list (as in a group chat's info page); outsiders cannot. */
  async members(userId: string, communityId: string): Promise<MemberView[]> {
    await this.actor(userId);
    const community = await this.prisma.community.findFirst({ where: { id: communityId, ...LIVE }, select: { id: true } });
    const mine = community
      ? await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { userId: true } })
      : null;
    if (!mine) throw new NotFoundException('Community not found.');
    const rows = await this.prisma.communityMember.findMany({
      where: { communityId },
      orderBy: { joinedAt: 'asc' },
      take: MAX_COMMUNITY_LIMIT,
      select: { role: true, joinedAt: true, user: { select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true } } },
    });
    // Owner first, then admins, then members (each group by join date).
    const rank = { OWNER: 0, ADMIN: 1, MEMBER: 2 } as const;
    return rows
      .map((m) => ({
        id: m.user.id,
        name: fullName(m.user),
        role: m.user.role,
        memberRole: m.role,
        isOwner: m.role === 'OWNER',
        joinedAt: m.joinedAt.toISOString(),
        avatarUrl: publicFileUrl(m.user.avatarKey),
      }))
      .sort((a, b) => rank[a.memberRole] - rank[b.memberRole]);
  }

  /** A member leaves. The owner cannot; they delete the community instead. */
  async leave(userId: string, communityId: string): Promise<{ left: true }> {
    await this.actor(userId);
    const community = await this.prisma.community.findFirst({ where: { id: communityId, ...LIVE }, select: { id: true, ownerId: true, channel: { select: { id: true } } } });
    const member = community
      ? await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { userId: true } })
      : null;
    if (!community || !member) throw new NotFoundException('You are not in this community.');
    if (community.ownerId === userId) throw new BadRequestException('You own this community. Delete it instead of leaving.');
    await this.removeMemberRows(communityId, community.channel?.id ?? null, userId);
    this.gateway.notifyUser(community.ownerId, COMMUNITY_UPDATE, { communityId });
    return { left: true };
  }

  /** Owner: registered runners managed by this organiser who are not yet in the community. */
  async eligibleRunners(userId: string, communityId: string): Promise<EligibleRunnerView[]> {
    await this.actor(userId);
    await this.ownedCommunity(userId, communityId);
    const [managed, existing] = await Promise.all([
      this.managedRunners(userId),
      this.prisma.communityMember.findMany({ where: { communityId }, select: { userId: true } }),
    ]);
    const memberSet = new Set(existing.map((e) => e.userId));
    return managed.filter((u) => !memberSet.has(u.id));
  }

  /** Owner adds one or more of their own registered runners. All or nothing: the batch must fit the free seats. */
  async addManagedRunners(userId: string, communityId: string, targetUserIds: string[]): Promise<{ added: number }> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    this.assertNotFrozen(community);
    if (!community.channelId) throw new BadRequestException('This community has no chat yet.');
    const channelId = community.channelId;

    const uniqueTargets = Array.from(new Set(targetUserIds.filter((id) => id && id !== userId)));
    if (uniqueTargets.length === 0) throw new BadRequestException('Select at least one runner to add.');

    // Only active runners registered by this organiser can be added.
    const allowedRunners = await this.prisma.user.findMany({
      where: { id: { in: uniqueTargets }, registeredByUserId: userId, role: Role.RUNNER, status: { in: ['ACTIVE', 'PENDING_APPROVAL'] } },
      select: { id: true },
    });
    const allowedIds = allowedRunners.map((u) => u.id);
    if (allowedIds.length === 0) throw new ForbiddenException('You can only add runners registered under your own organization.');

    const toAdd = await this.prisma.$transaction(async (tx) => {
      const seats = await this.takeSeats(tx, communityId);
      const existing = await tx.communityMember.findMany({ where: { communityId, userId: { in: allowedIds } }, select: { userId: true } });
      const alreadySet = new Set(existing.map((e) => e.userId));
      const fresh = allowedIds.filter((id) => !alreadySet.has(id));
      if (fresh.length === 0) return fresh;
      if (fresh.length > seats.free) {
        throw new ConflictException(
          seats.free === 0
            ? fullMessage(seats.maxMembers)
            : `Only ${plural(seats.free, 'place')} left in this community (limit ${seats.maxMembers}). Select fewer runners or request a higher limit.`,
        );
      }
      await tx.communityMember.createMany({ data: fresh.map((id) => ({ communityId, userId: id, role: 'MEMBER' as const })), skipDuplicates: true });
      await tx.chatMember.createMany({ data: fresh.map((id) => ({ channelId, userId: id })), skipDuplicates: true });
      return fresh;
    });
    if (toAdd.length === 0) return { added: 0 };

    await this.gateway.subscribe(toAdd, channelId);
    for (const id of [userId, ...toAdd]) this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
    await this.notifications?.notifyUsers({
      userIds: toAdd,
      category: 'APPROVAL',
      title: 'Added to community',
      message: `${community.name}: your organization added you to its community and group chat.`,
      href: communityHref(communityId),
    });
    return { added: toAdd.length };
  }

  /**
   * Owner or admin removes a member. The owner can remove anyone else; an admin only ordinary members (never the
   * owner or another admin). Allowed even while frozen (it only reduces the community).
   */
  async removeMember(userId: string, communityId: string, memberId: string): Promise<{ removed: true }> {
    await this.actor(userId);
    const community = await this.managedCommunity(userId, communityId);
    if (memberId === userId) throw new BadRequestException(community.myRole === 'OWNER' ? 'You own this community. Delete it instead.' : 'Use Leave community to leave it yourself.');
    const member = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId: memberId } }, select: { userId: true, role: true } });
    if (!member) throw new NotFoundException('That person is not in this community.');
    if (member.role === 'OWNER') throw new ForbiddenException('The owner cannot be removed.');
    if (member.role === 'ADMIN' && community.myRole !== 'OWNER') throw new ForbiddenException('Only the owner can remove an admin.');
    await this.removeMemberRows(communityId, community.channelId, memberId);
    await this.notifications?.notifyUser({
      userId: memberId,
      category: 'SYSTEM',
      title: 'Removed from community',
      message: `You were removed from ${community.name}.`,
      href: '/community',
    });
    return { removed: true };
  }

  /** Owner makes a member an admin, or dismisses an admin back to member. */
  async setMemberRole(userId: string, communityId: string, memberId: string, role: 'ADMIN' | 'MEMBER'): Promise<MemberView> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    if (memberId === userId) throw new BadRequestException('You are the owner of this community.');
    const member = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: memberId } },
      select: { role: true, joinedAt: true, user: { select: { id: true, firstName: true, lastName: true, role: true, status: true, avatarKey: true } } },
    });
    if (!member) throw new NotFoundException('That person is not in this community.');
    if (member.role === role) throw new ConflictException(role === 'ADMIN' ? 'This person is already an admin.' : 'This person is not an admin.');
    if (role === 'ADMIN' && !canUseChat(member.user)) throw new ConflictException('This account is not active, so it cannot be made an admin.');
    await this.prisma.communityMember.update({ where: { communityId_userId: { communityId, userId: memberId } }, data: { role } });
    this.gateway.notifyUser(memberId, COMMUNITY_UPDATE, { communityId });
    await this.notifications?.notifyUser({
      userId: memberId,
      category: 'SYSTEM',
      title: role === 'ADMIN' ? 'You are now a community admin' : 'Community admin role removed',
      message: role === 'ADMIN'
        ? `You can now answer join requests, remove members and edit the info of ${community.name}.`
        : `You are no longer an admin of ${community.name}.`,
      href: role === 'ADMIN' ? manageHref(communityId) : communityHref(communityId),
    });
    return { id: member.user.id, name: fullName(member.user), role: member.user.role, memberRole: role, isOwner: false, joinedAt: member.joinedAt.toISOString(), avatarUrl: publicFileUrl(member.user.avatarKey) };
  }

  /**
   * Owner or admin edits the group info (name, description, city, focus, ground); the group chat follows. Who can find and
   * join (visibility) and who can send messages are the owner's alone.
   */
  async update(userId: string, communityId: string, dto: UpdateCommunityDto): Promise<CommunityView> {
    await this.actor(userId);
    const community = await this.managedCommunity(userId, communityId);
    this.assertNotFrozen(community);
    assertPoint(dto.ground);
    const ownerOnly = (dto.visibility !== undefined && dto.visibility !== community.visibility) || (dto.adminsOnlyPost !== undefined && dto.adminsOnlyPost !== community.adminsOnlyPost);
    if (ownerOnly && community.myRole !== 'OWNER') throw new ForbiddenException('Only the owner can change who can join or who can send messages.');
    const data: Prisma.CommunityUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.focus !== undefined) data.focus = dto.focus || null;
    if (dto.visibility !== undefined && dto.visibility !== community.visibility) data.visibility = dto.visibility;
    if (dto.adminsOnlyPost !== undefined && dto.adminsOnlyPost !== community.adminsOnlyPost) data.adminsOnlyPost = dto.adminsOnlyPost;
    if (Object.keys(data).length === 0 && dto.ground === undefined) throw new BadRequestException('Nothing to change.');

    // Going private closes the door to outsiders: open requests are declined.
    const declined = data.visibility === 'PRIVATE'
      ? await this.prisma.communityJoinRequest.findMany({ where: { communityId, status: 'PENDING' }, select: { userId: true } })
      : [];

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(data).length) await tx.community.update({ where: { id: communityId }, data });
      if (dto.ground) {
        const ground = groundData(dto.ground);
        await tx.communityGround.upsert({ where: { communityId }, create: { communityId, ...ground }, update: ground });
      }
      const channelData: Prisma.ChatChannelUpdateInput = {};
      if (dto.name !== undefined) channelData.name = dto.name;
      if (dto.description !== undefined) channelData.description = channelDescription(dto.description);
      if (Object.keys(channelData).length) await tx.chatChannel.update({ where: { communityId }, data: channelData });
      if (declined.length) {
        await tx.communityJoinRequest.updateMany({ where: { communityId, status: 'PENDING' }, data: { status: 'REJECTED', decidedAt: new Date() } });
      }
    });
    await this.notifyMembers(communityId);
    if (declined.length) {
      const ids = declined.map((d) => d.userId);
      for (const id of ids) this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
      await this.notifications?.notifyUsers({
        userIds: ids,
        category: 'APPROVAL',
        title: 'Community join request closed',
        message: `${community.name} is now private and no longer takes join requests.`,
        href: '/community',
      });
    }
    return this.viewOne(userId, communityId);
  }

  /**
   * Soft delete (owner or admin): the community disappears, the group chat is archived and closed to everyone,
   * messages stay for moderation, open requests are dropped. The owner may then create a new community.
   */
  private async softDelete(communityId: string, channelId: string | null): Promise<string[]> {
    const memberIds = await this.memberIds(communityId);
    await this.prisma.$transaction(async (tx) => {
      await tx.community.update({ where: { id: communityId }, data: { deletedAt: new Date() } });
      if (channelId) {
        await tx.chatChannel.update({ where: { id: channelId }, data: { isArchived: true } });
        await tx.chatMember.deleteMany({ where: { channelId } });
      }
      await tx.communityJoinRequest.deleteMany({ where: { communityId, status: 'PENDING' } });
    });
    for (const id of memberIds) {
      if (channelId) await this.gateway.unsubscribe([id], channelId);
      this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
    }
    return memberIds;
  }

  /** Owner deletes the community. */
  async remove(userId: string, communityId: string): Promise<{ deleted: true }> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    await this.softDelete(community.id, community.channelId);
    return { deleted: true };
  }

  private async memberIds(communityId: string): Promise<string[]> {
    const rows = await this.prisma.communityMember.findMany({ where: { communityId }, select: { userId: true }, take: MAX_COMMUNITY_LIMIT });
    return rows.map((r) => r.userId);
  }

  private async notifyMembers(communityId: string): Promise<void> {
    for (const id of await this.memberIds(communityId)) this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId });
  }

  /** Open requests, oldest first, for the owner and admins. */
  async listRequests(userId: string, communityId: string): Promise<JoinRequestView[]> {
    await this.actor(userId);
    await this.managedCommunity(userId, communityId);
    const rows = await this.prisma.communityJoinRequest.findMany({
      where: { communityId, status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: { id: true, note: true, createdAt: true, user: { select: { id: true, firstName: true, lastName: true, role: true, avatarKey: true } } },
    });
    return rows.map((r) => ({ id: r.id, note: r.note, createdAt: r.createdAt.toISOString(), person: { id: r.user.id, name: fullName(r.user), role: r.user.role, avatarUrl: publicFileUrl(r.user.avatarKey) } }));
  }

  /** Approve or reject. Approving takes a seat and adds the person to the community and its group chat. */
  async decide(userId: string, requestId: string, approve: boolean): Promise<{ status: 'APPROVED' | 'REJECTED' }> {
    await this.actor(userId);
    const request = await this.prisma.communityJoinRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true, status: true, userId: true, communityId: true,
        user: { select: { id: true, role: true, status: true } },
        community: { select: { ownerId: true, name: true, deletedAt: true, frozenAt: true, channel: { select: { id: true } } } },
      },
    });
    if (!request || request.community.deletedAt) throw new NotFoundException('Request not found.');
    // The owner or an admin of that community answers; anyone else gets the same NotFound.
    if (request.community.ownerId !== userId) {
      const me = await this.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: request.communityId, userId } }, select: { role: true } });
      if (me?.role !== 'ADMIN') throw new NotFoundException('Request not found.');
    }
    if (request.status !== 'PENDING') throw new ConflictException('This request was already answered.');
    const channelId = request.community.channel?.id;
    if (approve) {
      if (!channelId) throw new BadRequestException('This community has no chat yet.');
      this.assertNotFrozen(request.community);
      // The account may have been suspended since it asked.
      if (!request.user || !canUseChat(request.user)) throw new ConflictException('This person can no longer join: their account is not active. Reject the request instead.');
    }

    await this.prisma.$transaction(async (tx) => {
      // Seat check first (under the row lock), so a full community leaves the request open.
      if (approve) {
        const seats = await this.takeSeats(tx, request.communityId);
        if (seats.free === 0) throw new ConflictException(fullMessage(seats.maxMembers));
      }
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
    for (const id of [request.userId, ...(await this.managerIds(request.communityId, request.community.ownerId))]) {
      this.gateway.notifyUser(id, COMMUNITY_UPDATE, { communityId: request.communityId });
    }
    await this.notifications?.notifyUser({
      userId: request.userId,
      category: 'APPROVAL',
      title: approve ? 'Community join request approved' : 'Community join request declined',
      message: approve
        ? `Your request to join ${request.community.name} was approved. You can now chat with members.`
        : `Your request to join ${request.community.name} was declined.`,
      href: approve ? communityHref(request.communityId) : '/community',
    });
    return { status: approve ? 'APPROVED' : 'REJECTED' };
  }

  // ---------- Member limit appeals ----------

  /** Owner asks the organisers to raise the member limit. One open appeal at a time. */
  async requestLimitIncrease(userId: string, communityId: string, requestedLimit: number, reason: string): Promise<CommunityView> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    this.assertNotFrozen(community);
    if (community.limitAppealStatus === 'PENDING') throw new ConflictException('You already asked for a higher limit. The organisers will reply soon.');
    if (requestedLimit <= community.maxMembers) throw new BadRequestException(`Ask for more than the current limit of ${community.maxMembers} members.`);
    if (requestedLimit > MAX_COMMUNITY_LIMIT) throw new BadRequestException(`A community can have at most ${MAX_COMMUNITY_LIMIT} members.`);

    const claimed = await this.prisma.community.updateMany({
      where: { id: communityId, ...LIVE, limitAppealStatus: { not: 'PENDING' } },
      data: { limitAppealRequested: requestedLimit, limitAppealReason: reason, limitAppealStatus: 'PENDING', limitAppealSubmittedAt: new Date(), limitAppealDecidedAt: null },
    });
    if (claimed.count === 0) throw new ConflictException('You already asked for a higher limit. The organisers will reply soon.');
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: 'Community limit appeal',
      message: `${community.name} asks to grow from ${community.maxMembers} to ${requestedLimit} members.`,
      href: '/admin/appeals/member-limit',
    });
    return this.viewOne(userId, communityId);
  }

  /** Owner changes the number or the reason of their open member-limit request. */
  async updateLimitAppeal(userId: string, communityId: string, requestedLimit: number, reason: string): Promise<CommunityView> {
    await this.actor(userId);
    const community = await this.ownedCommunity(userId, communityId);
    if (requestedLimit <= community.maxMembers) throw new BadRequestException(`Ask for more than the current limit of ${community.maxMembers} members.`);
    if (requestedLimit > MAX_COMMUNITY_LIMIT) throw new BadRequestException(`A community can have at most ${MAX_COMMUNITY_LIMIT} members.`);
    const changed = await this.prisma.community.updateMany({
      where: { id: communityId, ...LIVE, limitAppealStatus: 'PENDING' },
      data: { limitAppealRequested: requestedLimit, limitAppealReason: reason },
    });
    if (changed.count === 0) throw new NotFoundException('There is no open request to change.');
    return this.viewOne(userId, communityId);
  }

  /** Owner withdraws their open member-limit request. */
  async withdrawLimitAppeal(userId: string, communityId: string): Promise<CommunityView> {
    await this.actor(userId);
    await this.ownedCommunity(userId, communityId);
    const changed = await this.prisma.community.updateMany({
      where: { id: communityId, ...LIVE, limitAppealStatus: 'PENDING' },
      data: { limitAppealStatus: 'NONE', limitAppealRequested: null, limitAppealReason: null, limitAppealSubmittedAt: null, limitAppealDecidedAt: null },
    });
    if (changed.count === 0) throw new NotFoundException('There is no open request to withdraw.');
    return this.viewOne(userId, communityId);
  }

  // ---------- Community count (5 per organiser) and its appeals ----------

  private async quotaView(userId: string): Promise<CommunityQuotaView> {
    const [used, row] = await Promise.all([
      this.prisma.community.count({ where: { ownerId: userId, ...LIVE } }),
      this.prisma.communityOwnerQuota.findUnique({ where: { userId } }),
    ]);
    const max = row?.maxCommunities ?? DEFAULT_COMMUNITIES_PER_OWNER;
    return { max, used, remaining: Math.max(max - used, 0), appeal: quotaAppealOf(row) };
  }

  /** Organiser: how many communities they may own and have, and their appeal for more. */
  async quota(userId: string): Promise<CommunityQuotaView> {
    await this.organiser(userId);
    return this.quotaView(userId);
  }

  private quotaBounds(requested: number, max: number) {
    if (requested <= max) throw new BadRequestException(`Ask for more than your current limit of ${plural(max, 'community', 'communities')}.`);
    if (requested > MAX_COMMUNITIES_PER_OWNER) throw new BadRequestException(`You can ask for at most ${MAX_COMMUNITIES_PER_OWNER} communities.`);
  }

  /** Organiser asks the organisers to let them own more communities. One open request at a time. */
  async requestQuotaIncrease(userId: string, requested: number, reason: string): Promise<CommunityQuotaView> {
    await this.organiser(userId);
    const orgName = await this.ownerOrganisation(userId);
    const current = await this.quotaView(userId);
    if (current.appeal.status === 'PENDING') throw new ConflictException('You already asked for more communities. The organisers will reply soon.');
    this.quotaBounds(requested, current.max);
    await this.prisma.communityOwnerQuota.upsert({ where: { userId }, create: { userId }, update: {} });
    const claimed = await this.prisma.communityOwnerQuota.updateMany({
      where: { userId, appealStatus: { not: 'PENDING' } },
      data: { appealRequested: requested, appealReason: reason, appealStatus: 'PENDING', appealSubmittedAt: new Date(), appealDecidedAt: null, appealDecisionNote: null },
    });
    if (claimed.count === 0) throw new ConflictException('You already asked for more communities. The organisers will reply soon.');
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: 'Community limit appeal',
      message: `${orgName} asks to own ${requested} communities (now ${current.max}).`,
      href: '/admin/appeals/community-limit',
    });
    return this.quotaView(userId);
  }

  /** Organiser changes the number or the reason of their open request. */
  async updateQuotaAppeal(userId: string, requested: number, reason: string): Promise<CommunityQuotaView> {
    await this.organiser(userId);
    const current = await this.quotaView(userId);
    this.quotaBounds(requested, current.max);
    const changed = await this.prisma.communityOwnerQuota.updateMany({ where: { userId, appealStatus: 'PENDING' }, data: { appealRequested: requested, appealReason: reason } });
    if (changed.count === 0) throw new NotFoundException('There is no open request to change.');
    return this.quotaView(userId);
  }

  /** Organiser withdraws their open request. */
  async withdrawQuotaAppeal(userId: string): Promise<CommunityQuotaView> {
    await this.organiser(userId);
    const changed = await this.prisma.communityOwnerQuota.updateMany({
      where: { userId, appealStatus: 'PENDING' },
      data: { appealStatus: 'NONE', appealRequested: null, appealReason: null, appealSubmittedAt: null, appealDecidedAt: null, appealDecisionNote: null },
    });
    if (changed.count === 0) throw new NotFoundException('There is no open request to withdraw.');
    return this.quotaView(userId);
  }

  // ---------- Admin (ORGANIZER / SUPER_ADMIN; the role check is on the controller) ----------

  async adminList(query: AdminCommunitiesQueryDto): Promise<{ communities: AdminCommunityView[]; total: number; page: number; totalPages: number; pendingAppeals: number }> {
    const filter = query.filter ?? 'all';
    const term = query.q?.trim();
    const where: Prisma.CommunityWhereInput = {
      ...(filter === 'deleted' ? { deletedAt: { not: null } } : LIVE),
      ...(filter === 'appeals' ? { limitAppealStatus: 'PENDING' } : {}),
      ...(filter === 'appeal-history' ? { limitAppealStatus: { not: 'NONE' } } : {}),
      ...(filter === 'frozen' ? { frozenAt: { not: null } } : {}),
      ...(term ? searchWhere(term) : {}),
    };
    const page = Math.max(query.page ?? 1, 1);
    const [total, rows, pendingAppeals] = await Promise.all([
      this.prisma.community.count({ where }),
      this.prisma.community.findMany({
        where,
        orderBy: filter === 'appeals' ? { limitAppealSubmittedAt: 'asc' } : filter === 'appeal-history' ? { limitAppealSubmittedAt: 'desc' } : { createdAt: 'desc' },
        skip: (page - 1) * COMMUNITY_PAGE_SIZE,
        take: COMMUNITY_PAGE_SIZE,
        select: {
          id: true, name: true, clubName: true, city: true, visibility: true, maxMembers: true, frozenAt: true, frozenReason: true, deletedAt: true, createdAt: true,
          limitAppealStatus: true, limitAppealRequested: true, limitAppealReason: true, limitAppealSubmittedAt: true, limitAppealDecidedAt: true,
          owner: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
          ground: { select: { name: true } },
          _count: { select: { members: true } },
        },
      }),
      this.prisma.community.count({ where: { ...LIVE, limitAppealStatus: 'PENDING' } }),
    ]);
    return {
      total,
      page,
      totalPages: Math.max(Math.ceil(total / COMMUNITY_PAGE_SIZE), 1),
      pendingAppeals,
      communities: rows.map((r) => ({
        id: r.id, name: r.name, clubName: r.clubName, city: r.city, visibility: r.visibility,
        groundName: r.ground?.name ?? null,
        memberCount: r._count.members, maxMembers: r.maxMembers,
        owner: { id: r.owner.id, name: fullName(r.owner), email: r.owner.email, role: r.owner.role },
        frozenAt: r.frozenAt?.toISOString() ?? null, frozenReason: r.frozenReason, deletedAt: r.deletedAt?.toISOString() ?? null,
        limitAppeal: appealOf(r),
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Requests to own more communities: open ones (default) or every one with a decision too. */
  async adminQuotaAppeals(status: 'pending' | 'all' = 'pending'): Promise<{ appeals: AdminQuotaAppealView[]; pending: number }> {
    const [rows, pending] = await Promise.all([
      this.prisma.communityOwnerQuota.findMany({
        where: status === 'pending' ? { appealStatus: 'PENDING' } : { appealStatus: { not: 'NONE' } },
        orderBy: { appealSubmittedAt: status === 'pending' ? 'asc' : 'desc' },
        take: 500,
        include: {
          user: {
            select: {
              id: true, firstName: true, lastName: true, email: true, role: true,
              teamProfile: { select: { teamName: true } },
              schoolProfile: { select: { schoolName: true } },
              corporateProfile: { select: { companyName: true } },
            },
          },
        },
      }),
      this.prisma.communityOwnerQuota.count({ where: { appealStatus: 'PENDING' } }),
    ]);
    const used = await Promise.all(rows.map((r) => this.prisma.community.count({ where: { ownerId: r.userId, ...LIVE } })));
    return {
      pending,
      appeals: rows.map((r, i) => ({
        userId: r.userId,
        organisation: r.user.teamProfile?.teamName ?? r.user.schoolProfile?.schoolName ?? r.user.corporateProfile?.companyName ?? fullName(r.user),
        owner: { id: r.user.id, name: fullName(r.user), email: r.user.email, role: r.user.role },
        max: r.maxCommunities,
        used: used[i],
        appeal: quotaAppealOf(r),
      })),
    };
  }

  /** Approve (optionally a different number) or reject an organiser's request to own more communities. */
  async reviewQuotaAppeal(userId: string, decision: 'approve' | 'reject', approvedLimit: number | undefined, note: string | undefined, actor: CommunityAdminActor) {
    const row = await this.prisma.communityOwnerQuota.findUnique({ where: { userId } });
    if (!row || row.appealStatus !== 'PENDING') throw new ConflictException('There is no open request from this organiser.');
    const newLimit = decision === 'approve' ? (approvedLimit ?? row.appealRequested ?? row.maxCommunities) : row.maxCommunities;
    if (decision === 'approve') {
      if (newLimit <= row.maxCommunities) throw new BadRequestException(`Approve more than the current limit of ${row.maxCommunities}.`);
      if (newLimit > MAX_COMMUNITIES_PER_OWNER) throw new BadRequestException(`The limit can be at most ${MAX_COMMUNITIES_PER_OWNER}.`);
    }
    const claimed = await this.prisma.communityOwnerQuota.updateMany({
      where: { userId, appealStatus: 'PENDING' },
      data: {
        appealStatus: decision === 'approve' ? 'APPROVED' : 'REJECTED',
        appealDecidedAt: new Date(),
        appealDecisionNote: note || null,
        ...(decision === 'approve' ? { maxCommunities: newLimit } : {}),
      },
    });
    if (claimed.count === 0) throw new ConflictException('This request was already answered.');
    await this.prisma.auditLog.create({
      data: {
        actorEmail: actor.email ?? 'unknown', actorRole: actor.role ?? 'unknown',
        action: decision === 'approve' ? 'APPROVE_COMMUNITY_QUOTA' : 'REJECT_COMMUNITY_QUOTA',
        targetType: 'USER', targetId: userId,
        summary: (decision === 'approve' ? `Community limit ${row.maxCommunities} -> ${newLimit}` : 'Community limit request rejected') + (note ? `: ${note}` : ''),
      },
    });
    await this.notifications?.notifyUser({
      userId,
      category: 'APPROVAL',
      title: decision === 'approve' ? 'You can create more communities' : 'Community limit request declined',
      message: (decision === 'approve'
        ? `You can now own up to ${newLimit} communities.`
        : `Your request for more communities was declined. Your limit stays at ${row.maxCommunities}.`) + (note ? ` Note from the organisers: ${note}` : ''),
      href: manageHref(),
    });
    return { userId, status: decision === 'approve' ? 'APPROVED' : 'REJECTED', max: newLimit };
  }

  private async adminTarget(id: string) {
    const community = await this.prisma.community.findFirst({
      where: { id, ...LIVE },
      select: { id: true, name: true, ownerId: true, maxMembers: true, frozenAt: true, limitAppealStatus: true, limitAppealRequested: true, channel: { select: { id: true } }, _count: { select: { members: true } } },
    });
    if (!community) throw new NotFoundException('Community not found.');
    return community;
  }

  private async audit(actor: CommunityAdminActor, action: string, targetId: string, summary: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email ?? 'unknown', actorRole: actor.role ?? 'unknown', action, targetType: 'COMMUNITY', targetId, summary: summary.slice(0, 500) },
    });
  }

  /** Approve (optionally a different number) or reject an owner's request for a higher member limit. */
  async reviewLimitAppeal(id: string, decision: 'approve' | 'reject', approvedLimit: number | undefined, actor: CommunityAdminActor, note?: string) {
    const community = await this.adminTarget(id);
    if (community.limitAppealStatus !== 'PENDING') throw new ConflictException('There is no open limit appeal for this community.');
    const newLimit = decision === 'approve' ? (approvedLimit ?? community.limitAppealRequested ?? community.maxMembers) : community.maxMembers;
    if (decision === 'approve') {
      if (newLimit <= community.maxMembers) throw new BadRequestException(`Approve more than the current limit of ${community.maxMembers}.`);
      if (newLimit > MAX_COMMUNITY_LIMIT) throw new BadRequestException(`The limit can be at most ${MAX_COMMUNITY_LIMIT}.`);
    }
    const claimed = await this.prisma.community.updateMany({
      where: { id, ...LIVE, limitAppealStatus: 'PENDING' },
      data: { limitAppealStatus: decision === 'approve' ? 'APPROVED' : 'REJECTED', limitAppealDecidedAt: new Date(), ...(decision === 'approve' ? { maxMembers: newLimit } : {}) },
    });
    if (claimed.count === 0) throw new ConflictException('This appeal was already answered.');
    await this.audit(
      actor,
      decision === 'approve' ? 'APPROVE_COMMUNITY_LIMIT' : 'REJECT_COMMUNITY_LIMIT',
      id,
      (decision === 'approve' ? `${community.name}: member limit ${community.maxMembers} -> ${newLimit}` : `${community.name}: limit appeal rejected`) + (note ? `: ${note}` : ''),
    );
    this.gateway.notifyUser(community.ownerId, COMMUNITY_UPDATE, { communityId: id });
    await this.notifications?.notifyUser({
      userId: community.ownerId,
      category: 'APPROVAL',
      title: decision === 'approve' ? 'Community limit raised' : 'Community limit request declined',
      message: (decision === 'approve'
        ? `${community.name} can now have up to ${newLimit} members.`
        : `Your request for more members in ${community.name} was declined. The limit stays at ${community.maxMembers}.`) + (note ? ` Note from the organisers: ${note}` : ''),
      href: manageHref(id, 'settings'),
    });
    return { id, status: decision === 'approve' ? 'APPROVED' : 'REJECTED', maxMembers: newLimit };
  }

  /** Freeze: hidden from Discover, no joins or additions, group chat read-only. Unfreeze reverses it. */
  async setFrozen(id: string, frozen: boolean, reason: string | undefined, actor: CommunityAdminActor) {
    const community = await this.adminTarget(id);
    if (frozen === (community.frozenAt !== null)) throw new ConflictException(frozen ? 'This community is already frozen.' : 'This community is not frozen.');
    await this.prisma.community.update({ where: { id }, data: frozen ? { frozenAt: new Date(), frozenReason: reason ?? null } : { frozenAt: null, frozenReason: null } });
    await this.audit(actor, frozen ? 'FREEZE_COMMUNITY' : 'UNFREEZE_COMMUNITY', id, `${community.name}${frozen && reason ? `: ${reason}` : ''}`);
    await this.notifyMembers(id);
    await this.notifications?.notifyUser({
      userId: community.ownerId,
      category: 'SYSTEM',
      title: frozen ? 'Community frozen by the organisers' : 'Community unfrozen',
      message: frozen ? `${community.name} was frozen: ${reason ?? 'contact support for details.'} The group chat is read-only.` : `${community.name} is active again.`,
      href: manageHref(id),
    });
    return { id, frozen };
  }

  /** Admin delete (soft): same effect as the owner deleting it, with a reason the owner sees. */
  async adminDelete(id: string, reason: string, actor: CommunityAdminActor) {
    const community = await this.adminTarget(id);
    await this.softDelete(id, community.channel?.id ?? null);
    await this.audit(actor, 'DELETE_COMMUNITY', id, `${community.name}: ${reason}`);
    await this.notifications?.notifyUser({
      userId: community.ownerId,
      category: 'SYSTEM',
      title: 'Community removed by the organisers',
      message: `${community.name} was removed: ${reason}`,
      href: manageHref(),
    });
    return { id, deleted: true };
  }
}
