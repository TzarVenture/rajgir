import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InfluencerSocialAccount, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, UsersService, displayName, withIdentity } from '../users/users.service';
import type { AdminUpdateSocialAccountDto, CreateInfluencerDto, RegisterInfluencerWithAccountDto, SocialAccountDto, UpdateInfluencerDto } from './dto/create-influencer.dto';
import { EDITABLE_STATUSES, MAX_SOCIAL_ACCOUNTS, PLATFORM_LABELS, parseSocialProfile, type Platform } from './influencers.rules';
import { YouTubeFetcher } from './youtube.fetcher';

export type Editor = 'influencer' | 'admin';

type AccountData = Omit<Prisma.InfluencerSocialAccountUncheckedCreateInput, 'influencerId'> & { platform: Platform };

export const ACCOUNT_ORDER = [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }];

/** Numbers that must be fetched again: a day old or older. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

const clean = (value: string | null | undefined) => value?.trim() || null;

/** Profile columns from a form; fields left out stay as they are. */
export function profileData(dto: UpdateInfluencerDto): Prisma.InfluencerUncheckedUpdateInput {
  const data: Prisma.InfluencerUncheckedUpdateInput = {};
  if (dto.stageName !== undefined) data.stageName = clean(dto.stageName);
  if (dto.city !== undefined) data.city = clean(dto.city);
  if (dto.country !== undefined) data.country = clean(dto.country) ?? 'India';
  if (dto.bio !== undefined) data.bio = clean(dto.bio);
  if (dto.languages !== undefined) data.languages = clean(dto.languages);
  for (const key of ['targetNiche', 'collaborationDeliverables'] as const) {
    const value = dto[key];
    if (value === undefined) continue;
    if (!value.trim()) throw new BadRequestException(key === 'targetNiche' ? 'Enter your content niche.' : 'Tell us what you can offer.');
    data[key] = value.trim();
  }
  return data;
}

@Injectable()
export class InfluencersService {
  private readonly logger = new Logger(InfluencersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly youtube: YouTubeFetcher,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------- Registration ----------

  /** Everything needed to insert an influencer with their social accounts. Fails before any account is created. */
  async registrationData(dto: CreateInfluencerDto, by: Editor = 'influencer') {
    const accounts = await this.resolveAccounts(dto.socialAccounts, by);
    const main = accounts.find((a) => a.isPrimary) ?? accounts[0];
    const profile = profileData(dto);
    return {
      stageName: (profile.stageName as string | null) ?? null,
      city: (profile.city as string | null) ?? null,
      country: (profile.country as string) ?? 'India',
      bio: (profile.bio as string | null) ?? null,
      languages: (profile.languages as string | null) ?? null,
      targetNiche: profile.targetNiche as string,
      collaborationDeliverables: profile.collaborationDeliverables as string,
      // Read only by API versions from before socialAccounts existed.
      primaryPlatform: PLATFORM_LABELS[main.platform],
      profileUrl: main.url.slice(0, 255),
      followerCount: String(main.followers ?? ''),
      socialAccounts: { create: accounts },
    };
  }

  async registerInfluencerWithAccount(dto: RegisterInfluencerWithAccountDto) {
    const data = await this.registrationData(dto.registration);
    const { user, profile, session } = await this.users
      .createAccountAndRoleProfile({ ...dto.account, role: Role.INFLUENCER }, (tx, user) => tx.influencer.create({ data: { ...data, userId: user.id } }))
      .catch(this.duplicate);
    await this.announce(displayName(user), 'New influencer application');
    return { success: true, id: profile.id, fullName: displayName(user), email: user.email, status: profile.status, submittedAt: profile.submittedAt, session };
  }

  /** The signed-in user applies. The login stays active; approval lives only on the influencer profile. */
  async registerInfluencer(userId: string, dto: CreateInfluencerDto) {
    const data = await this.registrationData(dto);
    const { profile, user } = await this.users
      .createRoleProfile(userId, Role.INFLUENCER, 'ACTIVE', (tx) => tx.influencer.create({ data: { ...data, userId } }))
      .catch(this.duplicate);
    await this.announce(displayName(user), 'New influencer application');
    return { success: true, id: profile.id, fullName: displayName(user), email: user.email, status: profile.status, submittedAt: profile.submittedAt };
  }

  private readonly duplicate = (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('You have already submitted this registration.');
    }
    throw error;
  };

  private async announce(name: string, title: string, message = `${name} is waiting for review.`) {
    await this.notifications?.notifyAdmins({ category: 'APPROVAL', title, message, href: '/admin/influencers' });
  }

  options() {
    return { youtubeAuto: this.youtube.enabled };
  }

  // ---------- My profile ----------

  async me(userId: string) {
    const row = await this.prisma.influencer.findUnique({
      where: { userId },
      include: { user: { select: IDENTITY_SELECT }, socialAccounts: { orderBy: ACCOUNT_ORDER } },
    });
    if (!row) throw new NotFoundException('You have no influencer profile yet.');
    const { adminNotes: _staffOnly, ...mine } = withIdentity(row);
    return { ...mine, youtubeAuto: this.youtube.enabled };
  }

  /** The caller's own profile row, when its status allows changes. */
  private async editable(userId: string) {
    const row = await this.prisma.influencer.findUnique({ where: { userId } });
    if (!row) throw new NotFoundException('You have no influencer profile yet.');
    if (!EDITABLE_STATUSES.includes(row.status ?? 'pending')) {
      throw new ForbiddenException('Your influencer profile is not active. Contact the organisers for help.');
    }
    return row;
  }

  async updateMe(userId: string, dto: UpdateInfluencerDto) {
    const row = await this.editable(userId);
    await this.prisma.influencer.update({ where: { id: row.id }, data: profileData(dto) });
    return this.me(userId);
  }

  /** A rejected influencer applies again with the same (edited) profile. */
  async resubmit(userId: string) {
    const { count } = await this.prisma.influencer.updateMany({
      where: { userId, status: 'rejected' },
      data: { status: 'pending', statusReason: null, submittedAt: new Date() },
    });
    if (!count) throw new ConflictException('Only a rejected application can be sent again.');
    const me = await this.me(userId);
    await this.announce(me.fullName, 'Influencer applied again');
    return me;
  }

  async addMyAccount(userId: string, dto: SocialAccountDto) {
    const row = await this.editable(userId);
    return this.addAccount(row.id, dto, 'influencer');
  }

  async updateMyAccount(userId: string, accountId: string, dto: Partial<SocialAccountDto>) {
    const row = await this.editable(userId);
    return this.updateAccount(row.id, accountId, dto, 'influencer');
  }

  async removeMyAccount(userId: string, accountId: string) {
    const row = await this.editable(userId);
    return this.removeAccount(row.id, accountId);
  }

  // ---------- Social accounts (shared by the influencer and staff) ----------

  private async resolveAccounts(dtos: SocialAccountDto[], by: Editor): Promise<AccountData[]> {
    const accounts = await Promise.all(dtos.map((dto) => this.resolveAccount(dto, by)));
    const seen = new Set<string>();
    for (const a of accounts) {
      const key = `${a.platform}:${a.handle}`;
      if (seen.has(key)) throw new BadRequestException(`The same ${PLATFORM_LABELS[a.platform]} account is listed twice.`);
      seen.add(key);
    }
    const primary = Math.max(0, dtos.findIndex((d) => d.isPrimary));
    return accounts.map((a, i) => ({ ...a, isPrimary: i === primary }));
  }

  /** Checks the link and, for YouTube, gets the public numbers. Everywhere else the influencer gives the follower count. */
  private async resolveAccount(dto: Pick<SocialAccountDto, 'platform' | 'profile' | 'followers' | 'avgReach'>, by: Editor): Promise<AccountData> {
    const parsed = parseSocialProfile(dto.platform, dto.profile);
    if (parsed.ok === false) throw new BadRequestException(parsed.error);
    const data: AccountData = {
      platform: dto.platform,
      handle: parsed.handle,
      url: parsed.url,
      followers: dto.followers ?? null,
      avgReach: dto.avgReach ?? null,
      source: by,
      checkedAt: by === 'admin' ? new Date() : null,
      displayName: null,
      avatarUrl: null,
      totalViews: null,
      videoCount: null,
      fetchedAt: null,
      fetchError: null,
    };
    if (dto.platform === 'YOUTUBE' && this.youtube.enabled) {
      const result = await this.youtube.fetch(parsed.handle);
      data.fetchedAt = new Date();
      if (result.status === 'not_found') throw new BadRequestException('We could not find this YouTube channel. Check the link or @handle.');
      if (result.status === 'unavailable') data.fetchError = result.reason;
      else {
        const { followers, ...rest } = result.channel;
        Object.assign(data, rest);
        // A number typed by staff wins over the fetched one.
        if (!(by === 'admin' && dto.followers != null)) {
          data.followers = followers;
          data.source = 'auto';
        }
        return data;
      }
    }
    this.requireFollowers(data.platform, data.followers ?? null, by);
    return data;
  }

  private requireFollowers(platform: Platform, followers: number | null, by: Editor) {
    if (by === 'influencer' && platform !== 'WEBSITE' && followers === null) {
      throw new BadRequestException(`Enter the number of ${platform === 'YOUTUBE' ? 'subscribers' : 'followers'} for your ${PLATFORM_LABELS[platform]} account.`);
    }
  }

  /** Serialises changes to one influencer's accounts and links (limits, single main account). */
  private async locked<T>(influencerId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM influencers WHERE id = ${influencerId}::uuid FOR UPDATE`;
        return work(tx);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This social account is already on the profile.');
      }
      throw err;
    }
  }

  async addAccount(influencerId: string, dto: SocialAccountDto, by: Editor) {
    const data = await this.resolveAccount(dto, by);
    return this.locked(influencerId, async (tx) => {
      const count = await tx.influencerSocialAccount.count({ where: { influencerId } });
      if (count >= MAX_SOCIAL_ACCOUNTS) throw new BadRequestException(`You can add up to ${MAX_SOCIAL_ACCOUNTS} social accounts.`);
      const isPrimary = count === 0 || Boolean(dto.isPrimary);
      if (isPrimary) await tx.influencerSocialAccount.updateMany({ where: { influencerId }, data: { isPrimary: false } });
      return tx.influencerSocialAccount.create({ data: { ...data, influencerId, isPrimary } });
    });
  }

  private async requireAccount(influencerId: string, accountId: string): Promise<InfluencerSocialAccount & { platform: Platform }> {
    const row = await this.prisma.influencerSocialAccount.findFirst({ where: { id: accountId, influencerId } });
    if (!row) throw new NotFoundException('Social account not found.');
    return row as InfluencerSocialAccount & { platform: Platform };
  }

  async updateAccount(influencerId: string, accountId: string, dto: Partial<AdminUpdateSocialAccountDto>, by: Editor) {
    const current = await this.requireAccount(influencerId, accountId);
    const platform = dto.platform ?? current.platform;
    let data: Prisma.InfluencerSocialAccountUncheckedUpdateInput = {};

    const parsed = dto.profile !== undefined || dto.platform !== undefined ? parseSocialProfile(platform, dto.profile ?? current.url) : null;
    if (parsed && parsed.ok === false) throw new BadRequestException(parsed.error);
    const linkChanged = Boolean(parsed?.ok && (parsed.handle !== current.handle || platform !== current.platform));

    if (linkChanged) {
      // Another profile: every number belongs to the old one.
      data = await this.resolveAccount({ platform, profile: dto.profile ?? current.url, followers: dto.followers, avgReach: dto.avgReach }, by);
    } else {
      // Automatic YouTube numbers are not typed over by the influencer; staff can still correct them.
      const takeFollowers = dto.followers !== undefined && dto.followers !== current.followers && !(by === 'influencer' && current.source === 'auto');
      if (takeFollowers) {
        this.requireFollowers(platform, dto.followers ?? null, by);
        data.followers = dto.followers;
        data.source = by;
      }
      if (dto.avgReach !== undefined && dto.avgReach !== current.avgReach) data.avgReach = dto.avgReach;
      if (Object.keys(data).length) data.checkedAt = by === 'admin' ? new Date() : null;
    }
    if (by === 'admin' && dto.checked !== undefined) data.checkedAt = dto.checked ? new Date() : null;

    return this.locked(influencerId, async (tx) => {
      if (dto.isPrimary) {
        await tx.influencerSocialAccount.updateMany({ where: { influencerId, id: { not: accountId } }, data: { isPrimary: false } });
        data.isPrimary = true;
      }
      return tx.influencerSocialAccount.update({ where: { id: accountId }, data });
    });
  }

  async removeAccount(influencerId: string, accountId: string) {
    await this.requireAccount(influencerId, accountId);
    return this.locked(influencerId, async (tx) => {
      const rows = await tx.influencerSocialAccount.findMany({ where: { influencerId }, orderBy: ACCOUNT_ORDER, select: { id: true, isPrimary: true } });
      if (rows.length <= 1) throw new BadRequestException('Keep at least one social account. Add another one first.');
      await tx.influencerSocialAccount.delete({ where: { id: accountId } });
      const next = rows.find((r) => r.id !== accountId);
      if (next && rows.find((r) => r.id === accountId)?.isPrimary) {
        await tx.influencerSocialAccount.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      return { deleted: true };
    });
  }

  // ---------- Automatic YouTube numbers ----------

  /** Fetches one YouTube account again. A number corrected by staff is kept; the other figures are updated. */
  async refreshAccount(influencerId: string, accountId: string) {
    const account = await this.requireAccount(influencerId, accountId);
    if (account.platform !== 'YOUTUBE') throw new BadRequestException('Only YouTube numbers can be fetched automatically.');
    if (!this.youtube.enabled) throw new BadRequestException('Automatic YouTube numbers are not set up yet (YOUTUBE_API_KEY).');
    return this.refresh(account);
  }

  private async refresh(account: InfluencerSocialAccount) {
    const result = await this.youtube.fetch(account.handle);
    const data: Prisma.InfluencerSocialAccountUpdateManyMutationInput = { fetchedAt: new Date() };
    if (result.status === 'not_found') data.fetchError = 'YouTube no longer finds this channel.';
    else if (result.status === 'unavailable') data.fetchError = result.reason;
    else {
      const { followers, ...rest } = result.channel;
      Object.assign(data, rest, { fetchError: null });
      if (account.source !== 'admin') Object.assign(data, { followers, source: 'auto' });
    }
    // Only if nobody changed the link or the number while YouTube was answering.
    await this.prisma.influencerSocialAccount.updateMany({ where: { id: account.id, handle: account.handle, source: account.source }, data });
    return this.prisma.influencerSocialAccount.findUnique({ where: { id: account.id } });
  }

  /** Background refresh of numbers older than a day, oldest first, a few at a time. */
  async refreshStale(now = new Date(), batch = 50): Promise<number> {
    if (!this.youtube.enabled) return 0;
    const rows = await this.prisma.influencerSocialAccount.findMany({
      where: {
        platform: 'YOUTUBE',
        influencer: { status: { in: ['pending', 'approved'] } },
        OR: [{ fetchedAt: null }, { fetchedAt: { lt: new Date(now.getTime() - REFRESH_AFTER_MS) } }],
      },
      orderBy: { fetchedAt: { sort: 'asc', nulls: 'first' } },
      take: batch,
    });
    for (const row of rows) await this.refresh(row);
    return rows.length;
  }
}
