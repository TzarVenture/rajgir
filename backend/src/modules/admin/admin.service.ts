import { EVENT_SETTING_DEFAULTS, eventSettingError } from '../../common/constants/event-settings';
import { bibRangeKeyAliases, normalizeDistanceKey, resolveBibRange } from '../bibs/bib-ranges';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AccountStatus, Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService, supportHrefForRole } from '../notifications/notifications.service';
import { SupabaseService } from '../supabase/supabase.service';
import { ChatGateway } from '../chat/chat.gateway';
import { registrationState } from '../runners/registration-window';
import { publicLocation } from '../race-day/race-day.rules';
import { resolveMapsLink } from '../race-day/maps-link';
import { BROADCAST_CHANNELS } from './dto/admin.dto';
import {
  AnalyticsRangeError,
  MAX_DAILY_POINTS,
  REVENUE_SOURCES,
  SOURCE_LABELS,
  dailySeries,
  distributionStats,
  methodLabel,
  monthlySeries,
  pctChange,
  previousRange,
  resolveRange,
  sourceOf,
  weeklySeries,
  type ResolvedRange,
  type RevenueSource,
} from './payment-analytics';
import { releaseVendorStall } from '../registrations/vendor-stalls.util';
import { unreadVendorMessages } from '../registrations/vendor-ops.service';
import { cancelTourismBookingsForDeletedAccount } from '../tourism/tourism.util';
import { logSponsorEvent } from '../sponsors/sponsors.rules';
import { publicFileUrl } from '../storage/public-url';
import { feedFileKeys, removeFeedFiles } from '../feed/feed-files';
import { removeStatusFiles, statusFileKeys } from '../statuses/status-files';
import { detectImage } from '../storage/image-type';
import { StorageService } from '../storage/storage.service';

export const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024;

import { IDENTITY_SELECT, cleanNamePart, displayName, identityOf, normalizeEmail, normalizeMobile } from '../users/users.service';
import type {
  AppealType,
  ApplicationType,
  CreateAdminUserDto,
  CreateMediaDto,
  CreateNotificationDto,
  CreatePaymentDto,
  CreateSupportTicketDto,
  ApplicationDecision,
  Decision,
  PaymentAnalyticsQueryDto,
  UpdateAdminPermissionsDto,
  UpdateAdminUserDto,
  UpdateNotificationDto,
  UpdatePaymentDto,
  UpdateSupportTicketDto,
  UpsertCmsBlockDto,
  UpsertEventCategoryDto,
  UpsertSettingDto,
} from './dto/admin.dto';

/** The staff member performing an admin action (for audit entries and self-protection checks). */
/** Race location columns written by the category form (absent = keep). */
type RaceLocationFields = {
  locationName?: string | null;
  locationDirections?: string | null;
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  checkInRadiusM?: number;
};

export interface AdminActor {
  id: string;
  email: string;
  role: string;
}

/** Runs a write and turns Prisma "record not found" (P2025) into a 404 instead of a 500. */
async function orNotFound<T>(what: string, op: Promise<T>): Promise<T> {
  try {
    return await op;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new NotFoundException(`${what} not found`);
    throw err;
  }
}

/** Users per database round trip when a broadcast is resolved and delivered. */
const CAMPAIGN_BATCH = 1000;

/** Sponsor offers still waiting on the organisers (shown in the Appeals section). */
const OPEN_SPONSOR_OFFER = ['PENDING', 'IN_DISCUSSION'] as const;

/**
 * Applies an approval decision to the login account. Until approval is split from login status,
 * a rejection suspends the account, so approving a previously rejected application lifts that
 * suspension. Any other suspension was an admin decision and an approval never lifts it.
 */
async function applyReviewToUser(
  tx: Prisma.TransactionClient,
  userId: string,
  userStatus: AccountStatus,
  wasRejected: boolean,
) {
  await tx.user.updateMany({
    where: wasRejected ? { id: userId } : { id: userId, status: { not: 'SUSPENDED' } },
    data: { status: userStatus },
  });
}

/** Profile of an influencer whose details staff or the influencer still have to fill in. */
const EMPTY_INFLUENCER = { primaryPlatform: '', profileUrl: '', followerCount: '', targetNiche: '', collaborationDeliverables: '', status: 'pending' };

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly supabase?: SupabaseService,
    @Optional() private readonly chatGateway?: ChatGateway,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  /**
   * Drops the person's live chat connections. Used when their access changes (suspended, deleted,
   * role or status changed): a reconnect is checked again and joins only the rooms they may see now.
   */
  private disconnectChat(userId: string): void {
    try {
      this.chatGateway?.kick(userId);
    } catch (err) {
      this.logger.warn(`Could not disconnect chat for ${userId}: ${(err as Error).message}`);
    }
  }

  async getPlatformOverview() {
    const [
      runnersCount,
      kitsCollectedCount,
      volunteersCount,
      influencersCount,
      teamsCount,
      corporatesCount,
      schoolsCount,
      openIncidentsCount,
      pendingCorporates,
      pendingSchools,
      pendingSponsors,
      pendingVendors,
      pendingTourism,
      pendingVolunteers,
      pendingInfluencers,
      pendingTeamAppeals,
      pendingCorpAppeals,
      pendingSchoolAppeals,
      revenueResult,
      runnersByCategory,
      tshirtCounts,
      allCategories,
      runnersAwaitingRace,
    ] = await Promise.all([
      this.prisma.runnerRegistration.count(),
      this.prisma.runnerRegistration.count({ where: { kitCollectedAt: { not: null } } }),
      this.prisma.volunteer.count(),
      this.prisma.influencer.count(),
      this.prisma.teamProfile.count(),
      this.prisma.corporateProfile.count(),
      this.prisma.schoolProfile.count(),
      this.prisma.incident.count({ where: { status: { not: 'RESOLVED' } } }),
      this.prisma.corporateProfile.count({ where: { status: 'pending' } }),
      this.prisma.schoolProfile.count({ where: { status: 'pending' } }),
      this.prisma.sponsorProfile.count({ where: { status: 'pending' } }),
      this.prisma.vendorProfile.count({ where: { status: 'pending' } }),
      this.prisma.tourismProfile.count({ where: { status: 'pending' } }),
      this.prisma.volunteer.count({ where: { status: 'pending' } }),
      this.prisma.influencer.count({ where: { status: 'pending' } }),
      this.prisma.teamProfile.count({ where: { appealStatus: 'PENDING' } }),
      this.prisma.corporateProfile.count({ where: { appealStatus: 'PENDING' } }),
      this.prisma.schoolProfile.count({ where: { appealStatus: 'PENDING' } }),
      // Revenue counts only registrations whose payment is confirmed.
      this.prisma.runnerRegistration.aggregate({ where: { paymentStatus: 'CONFIRMED' }, _sum: { netAmount: true } }),
      this.prisma.runnerRegistration.groupBy({ by: ['raceCategoryId'], _count: { id: true } }),
      this.prisma.runnerRegistration.groupBy({ by: ['tshirtSize'], _count: { id: true } }),
      this.prisma.eventCategoryConfig.findMany({ select: { id: true, distance: true } }),
      this.prisma.runnerDraft.count(),
    ]);
    const distanceById = new Map(allCategories.map((c) => [c.id, c.distance]));

    return {
      totalRunners: runnersCount,
      /** Runners who registered with "choose my race later" and have not picked a race yet (not in totalRunners). */
      runnersAwaitingRace,
      kitsCollectedCount,
      totalVolunteers: volunteersCount,
      totalInfluencers: influencersCount,
      totalGroups: teamsCount + corporatesCount + schoolsCount,
      openIncidentsCount,
      pendingApprovalsCount:
        pendingCorporates +
        pendingSchools +
        pendingSponsors +
        pendingVendors +
        pendingTourism +
        pendingVolunteers +
        pendingInfluencers,
      pendingQuotaAppealsCount: pendingTeamAppeals + pendingCorpAppeals + pendingSchoolAppeals,
      totalRevenue: revenueResult._sum.netAmount || 0,
      categoryBreakdown: runnersByCategory.map((c) => ({
        distance: distanceById.get(c.raceCategoryId) ?? 'Unknown',
        count: c._count.id,
      })),
      tshirtBreakdown: tshirtCounts.map((t) => ({
        size: t.tshirtSize,
        count: t._count.id,
      })),
    };
  }

  async listUsers(limit = 500) {
    const users = await this.prisma.user.findMany({
      take: limit,
      orderBy: [{ role: 'asc' }, { firstName: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        registrationSource: true,
        createdAt: true,
        avatarKey: true,
      },
    });
    return users.map(({ avatarKey, ...user }) => ({ ...user, avatarUrl: publicFileUrl(avatarKey) }));
  }

  /** An influencer also gets a profile: the given one, or an empty one waiting for review in the Influencers section. */
  async createUser(dto: CreateAdminUserDto, actor: AdminActor, influencer?: Omit<Prisma.InfluencerUncheckedCreateInput, 'userId'>) {
    const firstName = cleanNamePart(dto.firstName);
    const lastName = cleanNamePart(dto.lastName);
    const email = normalizeEmail(dto.email);
    if (!firstName || !lastName) throw new BadRequestException('First and last name are required.');
    if (dto.password.length < 8) throw new BadRequestException('Password must be at least 8 characters.');

    let phone: string | null = null;
    if (dto.phone?.trim()) {
      phone = normalizeMobile(dto.phone);
      if (!phone) throw new BadRequestException('Enter a valid 10-digit mobile number.');
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ email }, ...(phone ? [{ phone }] : [])],
      },
    });
    if (existing) throw new ConflictException('An account with this email or mobile number already exists.');

    if (!this.supabase) throw new BadRequestException('Auth service is unavailable.');
    const { data, error } = await this.supabase.admin.auth.admin.createUser({
      email,
      password: dto.password,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`,
        phone,
      },
    });
    if (error || !data.user) {
      throw new BadRequestException(error?.message || 'Could not create auth user.');
    }

    const supabaseAuthId = data.user.id;
    const role = (dto.role ?? null) as Role | null;
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firstName,
            lastName,
            email,
            phone,
            supabaseAuthId,
            role,
            status: 'ACTIVE',
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            registrationSource: true,
            createdAt: true,
          },
        });
        if (role === Role.INFLUENCER) await tx.influencer.create({ data: { ...(influencer ?? EMPTY_INFLUENCER), userId: user.id } });

        return user;
      });

      await this.recordAuditLog(actor, 'CREATE_USER', 'USER', `Created user ${displayName(created)} (${created.email}) as ${created.role ?? 'No role'}`, created.id);
      return created;
    } catch (err) {
      await this.supabase?.admin.auth.admin.deleteUser(supabaseAuthId).catch(() => undefined);
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('An account with this email or mobile number already exists.');
      }
      throw err;
    }
  }

  async updateUser(userId: string, dto: UpdateAdminUserDto, actor: AdminActor) {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');

    // One Super Admin never edits another: changing their email or phone would let the editor reset the
    // password and sign in as them. Each Super Admin edits only their own details.
    if (existing.role === Role.SUPER_ADMIN && existing.id !== actor.id) {
      throw new ForbiddenException('Another Super Admin account cannot be edited. Each Super Admin manages their own details.');
    }
    if (existing.role === Role.SUPER_ADMIN && dto.role !== undefined) {
      throw new ForbiddenException('Cannot change the role of a Super Admin account.');
    }
    if (userId === actor.id && (dto.role !== undefined || dto.status !== undefined)) {
      throw new ForbiddenException('You cannot change your own role or status.');
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName !== undefined) data.firstName = cleanNamePart(dto.firstName);
    if (dto.lastName !== undefined) data.lastName = cleanNamePart(dto.lastName);
    if (dto.email !== undefined) data.email = normalizeEmail(dto.email);
    if (dto.phone !== undefined) {
      const trimmed = dto.phone.trim();
      if (!trimmed) {
        data.phone = null;
      } else {
        const phone = normalizeMobile(trimmed);
        if (!phone) throw new BadRequestException('Enter a valid 10-digit mobile number.');
        data.phone = phone;
      }
    }
    if (dto.role !== undefined) data.role = dto.role as Role;
    if (dto.status !== undefined) data.status = dto.status as AccountStatus;

    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update.');

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: userId },
          data,
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            registrationSource: true,
            createdAt: true,
          },
        });
        if (dto.role === Role.INFLUENCER) {
          await tx.influencer.upsert({ where: { userId }, update: {}, create: { ...EMPTY_INFLUENCER, userId } });
        } else if (dto.role !== undefined) {
          // No longer an influencer: the profile and its links stop. Staff can restore the profile if the role comes back.
          await tx.influencer.updateMany({ where: { userId }, data: { status: 'removed', statusReason: null } });
        }
        return user;
      });

      if (dto.email !== undefined && existing.supabaseAuthId && updated.email && updated.email !== existing.email) {
        await this.supabase?.admin.auth.admin.updateUserById(existing.supabaseAuthId, { email: updated.email }).catch(() => undefined);
      }

      if (dto.role !== undefined || dto.status !== undefined) this.disconnectChat(userId);
      await this.recordAuditLog(actor, 'UPDATE_USER', 'USER', `Updated user ${displayName(updated)} (${updated.email})`, userId);
      return updated;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Email or mobile number is already linked to another account.');
      }
      throw err;
    }
  }

  async deleteUser(userId: string, actor: AdminActor) {
    if (userId === actor.id) throw new ForbiddenException('You cannot delete your own account.');
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');
    if (existing.role === Role.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot delete a Super Admin account.');
    }

    // Read before the delete cascades the rows away.
    const feedKeys = await feedFileKeys(this.prisma, userId);
    const statusKeys = await statusFileKeys(this.prisma, userId);
    let refundsFlagged = 0;
    let tourismRefunds = 0;
    await this.prisma.$transaction(async (tx) => {
      // Open tourism bookings of this guest or partner are cancelled; paid ones are flagged for refund.
      tourismRefunds = await cancelTourismBookingsForDeletedAccount(tx, userId);
      // Give a deleted vendor's stall back to the inventory and keep their paid stall orders (flagged for refund);
      // the orders survive the profile delete because their vendor link is ON DELETE SET NULL.
      const vendor = await tx.vendorProfile.findUnique({ where: { userId }, select: { id: true } });
      if (vendor) {
        refundsFlagged = (await releaseVendorStall(tx, vendor.id, { refundReason: 'Vendor account deleted — refund the stall fee.' })).refundsFlagged;
      }
      // Void any active bibs owned by this runner before deleting the registration rows so history stays intact.
      const userRegs = await tx.runnerRegistration.findMany({ where: { userId }, select: { id: true } });
      if (userRegs.length > 0) {
        await tx.bib.updateMany({
          where: { registrationId: { in: userRegs.map((r) => r.id) }, status: { in: ['ASSIGNED', 'ISSUED'] } },
          data: { status: 'VOID', voidedAt: new Date(), notes: `Runner account deleted by ${actor.email}` },
        });
      }
      await tx.runnerRegistration.deleteMany({ where: { userId } });
      await tx.runnerDraft.deleteMany({ where: { userId } });
      const vol = await tx.volunteer.findUnique({ where: { userId } });
      if (vol) {
        await tx.volunteerAttendance.deleteMany({ where: { volunteerId: vol.id } });
        await tx.incident.deleteMany({ where: { volunteerId: vol.id } });
        await tx.volunteer.delete({ where: { userId } });
      }
      await tx.influencer.deleteMany({ where: { userId } });
      await tx.teamProfile.deleteMany({ where: { userId } });
      await tx.corporateProfile.deleteMany({ where: { userId } });
      await tx.schoolProfile.deleteMany({ where: { userId } });
      await tx.sponsorProfile.deleteMany({ where: { userId } });
      await tx.vendorProfile.deleteMany({ where: { userId } });
      await tx.tourismProfile.deleteMany({ where: { userId } });
      await tx.adminProfile.deleteMany({ where: { userId } });
      await tx.superAdminProfile.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });

    if (existing.supabaseAuthId) {
      await this.supabase?.admin.auth.admin.deleteUser(existing.supabaseAuthId).catch(() => undefined);
    }

    await removeFeedFiles(this.storage, feedKeys);
    await removeStatusFiles(this.storage, statusKeys);
    this.disconnectChat(userId);
    await this.recordAuditLog(actor, 'DELETE_USER', 'USER', `Deleted user ${displayName(existing)} (${existing.email})`, userId);
    if (refundsFlagged) {
      await this.notifications?.notifyAdmins({
        category: 'PAYMENT',
        title: 'Refund needed: deleted vendor',
        message: `${refundsFlagged} stall payment(s) of a deleted vendor account must be refunded.`,
        href: '/admin/stall-payments',
      });
    }
    if (tourismRefunds) {
      await this.notifications?.notifyAdmins({
        category: 'PAYMENT',
        title: 'Refund needed: tourism bookings of a deleted account',
        message: `${tourismRefunds} paid tourism booking(s) were cancelled when an account was deleted. Refund them.`,
        href: '/admin/tourism',
      });
    }
    return { success: true };
  }

  async setUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED', actor: AdminActor) {
    if (userId === actor.id) throw new ForbiddenException('You cannot change the status of your own account.');
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');
    if (existing.role === 'SUPER_ADMIN') {
      throw new BadRequestException('Cannot suspend a Super Admin account.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status },
      select: { id: true, status: true },
    });
    const verb = status === 'SUSPENDED' ? 'Suspended' : 'Reactivated';
    if (status === 'SUSPENDED') this.disconnectChat(userId);
    await this.recordAuditLog(actor, status === 'SUSPENDED' ? 'SUSPEND_USER' : 'REACTIVATE_USER', 'USER', `${verb} ${displayName(existing)} (${existing.email})`, userId);

    // If a Tourism Partner is suspended while guests hold active/paid bookings, alert both Admins (with full details)
    // and every affected guest so bookings can be reviewed, rebooked, or cancelled with refunds.
    if (status === 'SUSPENDED' && existing.role === 'TOURISM_PARTNER') {
      const partner = await this.prisma.tourismProfile.findUnique({
        where: { userId },
        select: { id: true, businessName: true },
      });
      if (partner) {
        const startOfToday = new Date();
        startOfToday.setUTCHours(0, 0, 0, 0);
        const affected = await this.prisma.tourismBooking.findMany({
          where: {
            partnerId: partner.id,
            status: { in: ['REQUESTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] },
            endDate: { gte: startOfToday },
          },
          select: { id: true, reference: true, userId: true, status: true, totalInr: true, packageTitle: true },
          orderBy: { startDate: 'asc' },
          take: 200,
        });
        if (affected.length > 0) {
          const paidRows = affected.filter((b) => b.status === 'CONFIRMED' || b.status === 'CHECKED_IN');
          const paidTotalInr = paidRows.reduce((sum, b) => sum + b.totalInr, 0);
          const refsPreview = affected.slice(0, 8).map((b) => b.reference).join(', ');
          const extra = affected.length > 8 ? ` (+${affected.length - 8} more)` : '';

          await Promise.all([
            this.notifications?.notifyAdmins({
              category: 'SYSTEM',
              title: `Suspended partner has ${affected.length} active booking${affected.length === 1 ? '' : 's'}`,
              message: `${partner.businessName} (${existing.email}) was suspended with ${affected.length} active booking(s) — ${paidRows.length} paid (₹${paidTotalInr.toLocaleString('en-IN')}). Refs: ${refsPreview}${extra}. Review, rebook, or cancel & refund.`,
              href: '/admin/tourism',
            }),
            ...affected
              .filter((b) => Boolean(b.userId))
              .map((b) =>
                this.notifications?.notifyUser({
                  userId: b.userId!,
                  category: 'SYSTEM',
                  title: `Update on your booking ${b.reference}`,
                  message: `The partner for "${b.packageTitle}" (${partner.businessName}) has been temporarily suspended. Our organisers are reviewing your booking and will contact you about next steps or a refund.`,
                  href: '/dashboard/bookings',
                }),
              ),
          ]);
          return {
            ...updated,
            affectedTourismBookings: {
              total: affected.length,
              paidCount: paidRows.length,
              paidTotalInr,
              references: affected.map((b) => b.reference),
            },
          };
        }
      }
    }

    return updated;
  }

  /**
   * Open items in every appeal queue, for the admin Appeals section: school and company profiles waiting for
   * approval, 50+ runner quota requests, requests for more than 5 communities, requests for more than 100
   * community members, and runner late-entry appeals.
   */
  async appealsSummary() {
    const pendingQuota = { appealStatus: 'PENDING' as const };
    const [schools, corporates, teams, corporateQuota, schoolQuota, communityLimit, memberLimit, lateEntry, volunteer, sponsorOffers, tourismPackages] = await Promise.all([
      this.prisma.schoolProfile.count({ where: { status: 'pending' } }),
      this.prisma.corporateProfile.count({ where: { status: 'pending' } }),
      this.prisma.teamProfile.count({ where: pendingQuota }),
      this.prisma.corporateProfile.count({ where: pendingQuota }),
      this.prisma.schoolProfile.count({ where: pendingQuota }),
      this.prisma.communityOwnerQuota.count({ where: pendingQuota }),
      this.prisma.community.count({ where: { deletedAt: null, limitAppealStatus: 'PENDING' } }),
      this.prisma.runnerLateAppeal.count({ where: { status: 'PENDING' } }),
      this.prisma.volunteer.count({ where: { status: 'pending', reappealCount: { gt: 0 } } }),
      this.prisma.sponsorOffer.count({ where: { status: { in: [...OPEN_SPONSOR_OFFER] } } }),
      this.prisma.tourismPackage.count({ where: { status: { in: ['DRAFT', 'PENDING'] } } }),
    ]);
    const counts = {
      profiles: schools + corporates,
      runnerLimit: teams + corporateQuota + schoolQuota,
      communityLimit,
      memberLimit,
      lateEntry,
      volunteer,
      sponsorOffers,
      tourismPackages,
    };
    return { ...counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
  }

  /** Live pending/actionable counts for every admin sidebar section. */
  async sidebarCounts() {
    const pendingQuota = { appealStatus: 'PENDING' as const };
    const [
      appeals,
      runners,
      volunteers,
      influencers,
      teams,
      schoolProfiles,
      schoolQuotas,
      corporateProfiles,
      corporateQuotas,
      sponsorProfiles,
      sponsorOffers,
      sponsorDeals,
      vendors,
      tourismPartners,
      tourismPackages,
      bookings,
      support,
      chatReports,
      reviewReports,
      communities,
    ] = await Promise.all([
      this.appealsSummary().then((s) => s.total),
      this.prisma.runnerLateAppeal.count({ where: { status: 'PENDING' } }),
      this.prisma.volunteer.count({ where: { status: 'pending' } }),
      this.prisma.influencer.count({ where: { status: 'pending' } }),
      this.prisma.teamProfile.count({ where: pendingQuota }),
      this.prisma.schoolProfile.count({ where: { status: 'pending' } }),
      this.prisma.schoolProfile.count({ where: pendingQuota }),
      this.prisma.corporateProfile.count({ where: { status: 'pending' } }),
      this.prisma.corporateProfile.count({ where: pendingQuota }),
      this.prisma.sponsorProfile.count({ where: { status: 'pending' } }),
      this.prisma.sponsorOffer.count({ where: { status: { in: [...OPEN_SPONSOR_OFFER] } } }),
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*)::bigint AS cnt
        FROM sponsor_messages sm
        JOIN sponsor_profiles sp ON sp.id = sm.sponsor_id
        WHERE sm.author_type = 'SPONSOR'
          AND (sp.staff_last_read_at IS NULL OR sm.created_at > sp.staff_last_read_at)
      `
        .then((r) => Number(r[0]?.cnt ?? 0))
        .catch(() => 0),
      this.prisma.vendorProfile.count({ where: { status: 'pending' } }),
      this.prisma.tourismProfile.count({ where: { status: 'pending' } }),
      this.prisma.tourismPackage.count({ where: { status: { in: ['DRAFT', 'PENDING'] } } }),
      this.prisma.tourismBooking.count({ where: { OR: [{ status: 'REQUESTED' }, { refundStatus: 'DUE' }] } }),
      this.prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      this.prisma.chatReport.count({ where: { status: 'PENDING' } }),
      this.prisma.$queryRaw<Array<{ cnt: bigint }>>`SELECT COUNT(*)::bigint AS cnt FROM tourism_review_reports WHERE status = 'OPEN'`
        .then((r) => Number(r[0]?.cnt ?? 0))
        .catch(() => 0),
      this.prisma.community.count({ where: { deletedAt: null, limitAppealStatus: 'PENDING' } }),
    ]);

    return {
      appeals,
      runners,
      volunteers,
      influencers,
      teams,
      schools: schoolProfiles + schoolQuotas,
      corporates: corporateProfiles + corporateQuotas,
      sponsors: sponsorProfiles + sponsorOffers,
      sponsorDeals,
      vendors,
      tourism: tourismPartners + tourismPackages,
      bookings,
      support,
      chatReports,
      moderationReports: chatReports + reviewReports,
      communities,
    };
  }

  /** List all quota appeals (50+ runner requests) from Teams, Corporates, and Schools. */
  async listQuotaAppeals() {
    const [teams, corporates, schools] = await Promise.all([
      this.prisma.teamProfile.findMany({
        where: { appealStatus: { not: 'NONE' } },
        orderBy: { appealSubmittedAt: 'desc' },
        include: { user: { select: IDENTITY_SELECT } },
      }),
      this.prisma.corporateProfile.findMany({
        where: { appealStatus: { not: 'NONE' } },
        orderBy: { appealSubmittedAt: 'desc' },
        include: { user: { select: IDENTITY_SELECT } },
      }),
      this.prisma.schoolProfile.findMany({
        where: { appealStatus: { not: 'NONE' } },
        orderBy: { appealSubmittedAt: 'desc' },
        include: { user: { select: IDENTITY_SELECT } },
      }),
    ]);

    return [
      ...teams.map((t) => ({
        type: 'team' as const,
        id: t.id,
        organizationName: t.teamName,
        contact: identityOf(t.user),
        currentQuota: t.maxRunnerQuota,
        requestedQuota: t.appealRequestedQuota,
        reason: t.appealReason,
        status: t.appealStatus,
        submittedAt: t.appealSubmittedAt,
      })),
      ...corporates.map((c) => ({
        type: 'corporate' as const,
        id: c.id,
        organizationName: c.companyName,
        contact: identityOf(c.user),
        currentQuota: c.maxRunnerQuota,
        requestedQuota: c.appealRequestedQuota,
        reason: c.appealReason,
        status: c.appealStatus,
        submittedAt: c.appealSubmittedAt,
      })),
      ...schools.map((s) => ({
        type: 'school' as const,
        id: s.id,
        organizationName: s.schoolName,
        contact: identityOf(s.user),
        currentQuota: s.maxRunnerQuota,
        requestedQuota: s.appealRequestedQuota,
        reason: s.appealReason,
        status: s.appealStatus,
        submittedAt: s.appealSubmittedAt,
      })),
    ];
  }

  /** Approve or reject a 50+ runner quota appeal. */
  async reviewQuotaAppeal(type: AppealType, id: string, decision: Decision, approvedQuota: number | undefined, actor: AdminActor) {
    const result = await this.applyQuotaAppealDecision(type, id, decision, approvedQuota);
    const outcome = decision === 'approve' ? `approved (limit ${'maxRunnerQuota' in result ? result.maxRunnerQuota : '-'})` : 'rejected';
    await this.recordAuditLog(actor, decision === 'approve' ? 'APPROVE_QUOTA_APPEAL' : 'REJECT_QUOTA_APPEAL', type.toUpperCase(), `Quota appeal ${outcome}`, id);
    await this.notifications?.notifyUser({
      userId: result.userId,
      category: 'APPROVAL',
      title: decision === 'approve' ? 'Runner limit raised' : 'Runner limit request declined',
      message: decision === 'approve'
        ? `You can now register up to ${result.maxRunnerQuota} runners.`
        : `Your request to register more runners was declined. Your limit stays at ${result.maxRunnerQuota}.`,
      href: `/dashboard/${type}/roster`,
    });
    return result;
  }

  private async applyQuotaAppealDecision(type: AppealType, id: string, decision: Decision, approvedQuota?: number) {
    if (!['team', 'corporate', 'school'].includes(type)) {
      throw new BadRequestException('Invalid group type');
    }

    const updateQuota = async (currentRequested: number | null) => {
      if (decision === 'approve') {
        const nextQuota = approvedQuota ?? currentRequested;
        if (!nextQuota || nextQuota < 51) {
          throw new BadRequestException('Approved quota must be greater than 50.');
        }
        return { appealStatus: 'APPROVED' as const, maxRunnerQuota: nextQuota };
      }
      return { appealStatus: 'REJECTED' as const };
    };

    if (type === 'team') {
      const existing = await this.prisma.teamProfile.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Team profile not found');
      const data = await updateQuota(existing.appealRequestedQuota);
      return this.prisma.teamProfile.update({ where: { id }, data });
    }
    if (type === 'corporate') {
      const existing = await this.prisma.corporateProfile.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Corporate profile not found');
      const data = await updateQuota(existing.appealRequestedQuota);
      return this.prisma.corporateProfile.update({ where: { id }, data });
    }

    const existing = await this.prisma.schoolProfile.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('School profile not found');
    const data = await updateQuota(existing.appealRequestedQuota);
    return this.prisma.schoolProfile.update({ where: { id }, data });
  }

  /**
   * Volunteer re-appeals: every application that was re-appealed at least once after a rejection.
   * Waiting = status pending; the latest decision is kept on the row (approved / rejected again).
   */
  async listVolunteerAppeals() {
    const rows = await this.prisma.volunteer.findMany({
      where: { reappealCount: { gt: 0 } },
      orderBy: { reappealedAt: 'desc' },
      take: 500,
      include: { user: { select: IDENTITY_SELECT } },
    });
    return rows.map((v) => {
      const who = identityOf(v.user);
      return {
        id: v.id,
        userId: v.userId,
        fullName: who.fullName,
        email: who.email,
        phone: who.phone,
        rolePreference: v.rolePreference,
        status: (v.status ?? 'pending') as string,
        reappealCount: v.reappealCount,
        reappealReason: v.reappealReason,
        reappealedAt: v.reappealedAt,
        rejectedAt: v.rejectedAt,
        rejectionNote: v.rejectionNote,
        firstSubmittedAt: v.submittedAt,
      };
    });
  }

  /** The re-appeal must still be waiting, so two staff (or a stale page) cannot decide it twice. */
  async assertOpenVolunteerAppeal(id: string) {
    const v = await this.prisma.volunteer.findUnique({ where: { id }, select: { status: true, reappealCount: true } });
    if (!v || v.reappealCount === 0) throw new NotFoundException('Volunteer re-appeal not found.');
    if ((v.status ?? 'pending') !== 'pending') throw new ConflictException('This re-appeal was already decided. Reload to see the decision.');
  }

  /** List all runner late-entry appeals for closed race categories. */
  async listRunnerAppeals() {
    const appeals = await this.prisma.runnerLateAppeal.findMany({
      orderBy: { createdAt: 'desc' },
      include: { category: { select: { id: true, distance: true, title: true } } },
    });
    return appeals.map((a) => ({
      id: a.id,
      userId: a.userId,
      fullName: a.fullName,
      email: a.email,
      phone: a.phone,
      categoryId: a.categoryId,
      categoryDistance: a.category.distance,
      categoryTitle: a.category.title,
      reason: a.reason,
      status: a.status,
      adminNote: a.adminNote,
      expiresAt: a.expiresAt,
      createdAt: a.createdAt,
      reviewedAt: a.reviewedAt,
      usedAt: a.usedAt,
    }));
  }

  /** Approve or reject a runner's late-entry appeal. Approving opens a personal time-limited window. */
  async reviewRunnerAppeal(
    id: string,
    decision: Decision,
    hoursValid: number | undefined,
    note: string | undefined,
    actor: AdminActor,
  ) {
    const existing = await this.prisma.runnerLateAppeal.findUnique({
      where: { id },
      include: { category: { select: { distance: true } } },
    });
    if (!existing) throw new NotFoundException('Runner appeal not found');
    if (existing.status === 'USED') {
      throw new BadRequestException('This appeal has already been used to complete a registration.');
    }

    const now = new Date();
    const hours = hoursValid ?? 48;
    const expiresAt = decision === 'approve' ? new Date(now.getTime() + hours * 60 * 60 * 1000) : null;

    const updated = await this.prisma.runnerLateAppeal.update({
      where: { id },
      data: {
        status: decision === 'approve' ? 'APPROVED' : 'REJECTED',
        adminNote: note?.trim() || null,
        expiresAt,
        reviewedById: actor.id,
        reviewedAt: now,
      },
    });

    await this.recordAuditLog(
      actor,
      decision === 'approve' ? 'APPROVE_RUNNER_LATE_APPEAL' : 'REJECT_RUNNER_LATE_APPEAL',
      'RUNNER',
      `${decision === 'approve' ? `Approved (${hours}h)` : 'Rejected'} late-entry appeal for ${existing.category.distance} (${existing.email})`,
      id,
    );
    return updated;
  }

  /** Deletes a late-entry appeal row from history (audit log entry retained). */
  async deleteRunnerAppeal(id: string, actor: AdminActor) {
    const appeal = await this.prisma.runnerLateAppeal.findUnique({
      where: { id },
      select: { id: true, fullName: true, email: true, status: true, category: { select: { distance: true } } },
    });
    if (!appeal) throw new NotFoundException('Late-entry appeal not found.');
    await this.prisma.runnerLateAppeal.delete({ where: { id } });
    await this.recordAuditLog(
      actor,
      'DELETE_RUNNER_APPEAL',
      'RUNNER_APPEAL',
      `Deleted ${appeal.status} late-entry appeal from ${appeal.fullName || appeal.email} (${appeal.category.distance})`,
      id,
    );
    return { deleted: true, id };
  }

  /** Tells a sponsor what the organisers decided about one of their offers or giveaways (with the note, if any). */
  private async notifySponsorDecision(sponsorUserId: string, kind: 'offer' | 'giveaway', title: string, status: string, note?: string | null) {
    const verdict =
      status === 'APPROVED' ? 'approved' : status === 'IN_DISCUSSION' ? 'marked for discussion' : status === 'REJECTED' ? 'not approved' : 'removed';
    const heading =
      status === 'APPROVED' ? `Sponsor ${kind} approved` : status === 'IN_DISCUSSION' ? `Sponsor ${kind}: let's discuss` : status === 'REJECTED' ? `Sponsor ${kind} not approved` : `Sponsor ${kind} removed`;
    await this.notifications?.notifyUser({
      userId: sponsorUserId,
      category: 'APPROVAL',
      title: heading,
      message: `Your ${kind} "${title}" was ${verdict} by the organisers.${note?.trim() ? ` Note: ${note.trim()}` : ''}`,
      href: '/dashboard/sponsor/deliverables',
    });
  }

  /** List all sponsor offers and giveaways for admin review. */
  async listSponsorSubmissions() {
    const [offers, giveaways] = await Promise.all([
      this.prisma.sponsorOffer.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          sponsor: {
            select: {
              id: true,
              brandName: true,
              tierInterest: true,
              user: { select: IDENTITY_SELECT },
            },
          },
        },
      }),
      this.prisma.sponsorGiveaway.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          sponsor: {
            select: {
              id: true,
              brandName: true,
              tierInterest: true,
              user: { select: IDENTITY_SELECT },
            },
          },
        },
      }),
    ]);

    return {
      offers: offers.map((o) => ({
        ...o,
        brandName: o.sponsor.brandName,
        tierInterest: o.sponsor.tierInterest,
        contact: identityOf(o.sponsor.user),
      })),
      giveaways: giveaways.map((g) => ({
        ...g,
        brandName: g.sponsor.brandName,
        tierInterest: g.sponsor.tierInterest,
        contact: identityOf(g.sponsor.user),
      })),
    };
  }

  /**
   * Approve, discuss or reject a sponsor offer or giveaway. `version` is the item's updatedAt as the admin saw it:
   * if the sponsor edited it since (or another admin decided), the decision is refused (409) instead of approving
   * text the admin never read. The write itself is guarded the same way, so two decisions cannot both land.
   */
  private async reviewSponsorItem(
    kind: 'offer' | 'giveaway',
    id: string,
    decision: 'approve' | 'discuss' | 'reject',
    note: string | undefined,
    actor: AdminActor,
    extra: { isActive?: boolean; version?: string } = {},
  ) {
    const existing =
      kind === 'offer'
        ? await this.prisma.sponsorOffer.findUnique({ where: { id }, include: { sponsor: { select: { id: true, brandName: true, userId: true } } } })
        : await this.prisma.sponsorGiveaway.findUnique({ where: { id }, include: { sponsor: { select: { id: true, brandName: true, userId: true } } } });
    if (!existing) throw new NotFoundException(`Sponsor ${kind} not found.`);
    const stale = () =>
      new ConflictException(`This ${kind} was changed by the sponsor or another admin after you opened it. Reload to see the latest version.`);
    if (extra.version && existing.updatedAt.toISOString() !== extra.version) throw stale();

    const status = decision === 'approve' ? 'APPROVED' : decision === 'discuss' ? 'IN_DISCUSSION' : 'REJECTED';
    const where = { id, updatedAt: existing.updatedAt };
    const data = {
      status,
      adminNote: note?.trim() || null,
      reviewedById: actor.id,
      reviewedAt: new Date(),
      ...(kind === 'giveaway' && extra.isActive !== undefined ? { isActive: extra.isActive } : {}),
    };
    const { count } =
      kind === 'offer' ? await this.prisma.sponsorOffer.updateMany({ where, data }) : await this.prisma.sponsorGiveaway.updateMany({ where, data });
    if (!count) throw stale();
    const updated =
      kind === 'offer'
        ? await this.prisma.sponsorOffer.findUniqueOrThrow({ where: { id } })
        : await this.prisma.sponsorGiveaway.findUniqueOrThrow({ where: { id } });

    const label = kind === 'offer' ? 'OFFER' : 'GIVEAWAY';
    await this.recordAuditLog(
      actor,
      `SPONSOR_${label}_${status}`,
      'SPONSOR',
      `${status} sponsor ${kind} "${existing.title}" from ${existing.sponsor.brandName}`,
      id,
    );
    const verdict = status === 'APPROVED' ? 'approved' : status === 'IN_DISCUSSION' ? 'marked for discussion' : 'not approved';
    await logSponsorEvent(
      this.prisma,
      existing.sponsor.id,
      `${kind === 'offer' ? 'Offer' : 'Giveaway'} "${existing.title}" ${verdict}.${note?.trim() ? ` Note: ${note.trim()}` : ''}`,
      label,
      id,
    );
    await this.notifySponsorDecision(existing.sponsor.userId, kind, existing.title, status, note);
    return updated;
  }

  reviewSponsorOffer(id: string, decision: 'approve' | 'discuss' | 'reject', note: string | undefined, actor: AdminActor, version?: string) {
    return this.reviewSponsorItem('offer', id, decision, note, actor, { version });
  }

  reviewSponsorGiveaway(
    id: string,
    decision: 'approve' | 'discuss' | 'reject',
    note: string | undefined,
    isActive: boolean | undefined,
    actor: AdminActor,
    version?: string,
  ) {
    return this.reviewSponsorItem('giveaway', id, decision, note, actor, { isActive, version });
  }

  async deleteSponsorOffer(id: string, actor: AdminActor) {
    const existing = await this.prisma.sponsorOffer.findUnique({
      where: { id },
      include: { sponsor: { select: { id: true, brandName: true, userId: true } } },
    });
    if (!existing) throw new NotFoundException('Sponsor offer not found.');
    await this.prisma.sponsorOffer.delete({ where: { id } });
    await this.recordAuditLog(actor, 'DELETE_SPONSOR_OFFER', 'SPONSOR', `Deleted offer "${existing.title}" (${existing.sponsor.brandName})`, id);
    await logSponsorEvent(this.prisma, existing.sponsor.id, `Offer "${existing.title}" was removed by the organisers.`, 'OFFER', id);
    await this.notifySponsorDecision(existing.sponsor.userId, 'offer', existing.title, 'DELETED');
    return { success: true };
  }

  async deleteSponsorGiveaway(id: string, actor: AdminActor) {
    const existing = await this.prisma.sponsorGiveaway.findUnique({
      where: { id },
      include: { sponsor: { select: { id: true, brandName: true, userId: true } } },
    });
    if (!existing) throw new NotFoundException('Sponsor giveaway not found.');
    await this.prisma.sponsorGiveaway.delete({ where: { id } });
    await this.recordAuditLog(actor, 'DELETE_SPONSOR_GIVEAWAY', 'SPONSOR', `Deleted giveaway "${existing.title}" (${existing.sponsor.brandName})`, id);
    await logSponsorEvent(this.prisma, existing.sponsor.id, `Giveaway "${existing.title}" was removed by the organisers.`, 'GIVEAWAY', id);
    await this.notifySponsorDecision(existing.sponsor.userId, 'giveaway', existing.title, 'DELETED');
    return { success: true };
  }

  /** List pending/reviewed Group & Partner applications for admin review. */
  async listApplications() {
    const [corporates, schools, sponsors, vendors, tourism, teams] = await Promise.all([
      this.prisma.corporateProfile.findMany({ orderBy: { submittedAt: 'desc' }, include: { user: { select: IDENTITY_SELECT } } }),
      this.prisma.schoolProfile.findMany({ orderBy: { submittedAt: 'desc' }, include: { user: { select: IDENTITY_SELECT } } }),
      this.prisma.sponsorProfile.findMany({ orderBy: { submittedAt: 'desc' }, include: { user: { select: IDENTITY_SELECT } } }),
      this.prisma.vendorProfile.findMany({
        orderBy: { submittedAt: 'desc' },
        include: {
          user: { select: { ...IDENTITY_SELECT, status: true } },
          expoStalls: {
            select: {
              id: true,
              stallNumber: true,
              expoZone: true,
              stallSize: true,
              fee: true,
              powerFee: true,
              moveInSlot: true,
              raceCategoryId: true,
              raceCategory: { select: { id: true, distance: true, title: true } },
            },
          },
          stallOrders: { where: { status: { in: ['PAID', 'REFUND_DUE'] } }, select: { id: true, status: true, amountPaise: true } },
          products: { select: { status: true } },
          stallInterests: { where: { status: { in: ['PENDING', 'APPROVED'] } }, select: { id: true, stallId: true, status: true } },
          stallAppeals: { where: { status: 'PENDING' }, select: { id: true } },
          documentRequests: { where: { status: { in: ['REQUESTED', 'UPLOADED'] } }, select: { id: true, status: true } },
        },
      }),
      this.prisma.tourismProfile.findMany({ orderBy: { submittedAt: 'desc' }, include: { user: { select: IDENTITY_SELECT }, _count: { select: { documents: true } } } }),
      this.prisma.teamProfile.findMany({ orderBy: { createdAt: 'desc' }, include: { user: { select: { ...IDENTITY_SELECT, status: true } } } }),
    ]);

    const vendorUnread = await unreadVendorMessages(this.prisma);
    return {
      corporates: corporates.map((c) => ({ ...c, contact: identityOf(c.user) })),
      schools: schools.map((s) => ({ ...s, contact: identityOf(s.user) })),
      sponsors: sponsors.map((s) => ({ ...s, contact: identityOf(s.user) })),
      // The private document key never leaves the API; admins download the certificate through admin/vendors/:id/fssai-document.
      vendors: vendors.map(({ fssaiDocKey, stallOrders, products, expoStalls, stallInterests, stallAppeals, documentRequests, ...v }) => ({
        ...v,
        expoStall: expoStalls[0] ?? null,
        expoStalls,
        productCount: products?.length ?? 0,
        productsApproved: products?.filter((p) => p.status === 'APPROVED').length ?? 0,
        activeInterests: stallInterests?.length ?? 0,
        pendingAppeals: stallAppeals?.length ?? 0,
        pendingDocs: documentRequests?.length ?? 0,
        unreadMessages: vendorUnread.get(v.id) ?? 0,
        hasFssaiDocument: Boolean(fssaiDocKey),
        accountStatus: v.user.status,
        paidStallOrders: stallOrders.filter((o) => o.status === 'PAID').length,
        refundDueOrders: stallOrders.filter((o) => o.status === 'REFUND_DUE').length,
        contact: identityOf(v.user),
      })),
      // Verification documents stay private: staff open them from Tourism → Partners.
      tourism: tourism.map(({ _count, ...t }) => ({ ...t, documentCount: _count.documents, verified: Boolean(t.verifiedAt), contact: identityOf(t.user) })),
      teams: teams.map((t) => ({ ...t, status: t.user.status, contact: identityOf(t.user) })),
    };
  }

  /** Lists every runner created by a Team, School, or Corporate account (both RunnerDraft and RunnerRegistration). */
  async getGroupRunners(orgUserId: string) {
    const org = await this.prisma.user.findUnique({
      where: { id: orgUserId },
      select: {
        id: true,
        role: true,
        status: true,
        firstName: true,
        lastName: true,
        email: true,
        teamProfile: { select: { teamName: true, maxRunnerQuota: true } },
        schoolProfile: { select: { schoolName: true, maxRunnerQuota: true } },
        corporateProfile: { select: { companyName: true, maxRunnerQuota: true } },
      },
    });
    if (!org || (!org.teamProfile && !org.schoolProfile && !org.corporateProfile)) {
      throw new NotFoundException('Team, school, or corporate organisation not found.');
    }

    const orgName =
      org.teamProfile?.teamName ||
      org.schoolProfile?.schoolName ||
      org.corporateProfile?.companyName ||
      `${org.firstName} ${org.lastName}`.trim();
    const maxRunnerQuota =
      org.teamProfile?.maxRunnerQuota ??
      org.schoolProfile?.maxRunnerQuota ??
      org.corporateProfile?.maxRunnerQuota ??
      50;

    const rows = await this.prisma.user.findMany({
      where: { registeredByUserId: orgUserId, role: Role.RUNNER },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,
        runnerDraft: { select: { id: true, bibName: true, tshirtSize: true, gender: true } },
        runnerRegistrations: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            registrationNumber: true,
            paymentStatus: true,
            bibNumber: true,
            bibName: true,
            tshirtSize: true,
            gender: true,
            netAmount: true,
            kitCollectedAt: true,
            raceCategory: { select: { distance: true, title: true } },
          },
        },
      },
    });

    const runners = rows.map((u) => {
      const reg = u.runnerRegistrations[0];
      if (reg) {
        const entryStatus = reg.paymentStatus === 'CONFIRMED' ? ('PAID' as const) : ('PAYMENT_PENDING' as const);
        return {
          userId: u.id,
          fullName: `${u.firstName} ${u.lastName}`.trim(),
          email: u.email,
          phone: u.phone,
          entryStatus,
          registrationNumber: reg.registrationNumber,
          distance: reg.raceCategory.distance,
          raceTitle: reg.raceCategory.title,
          bibNumber: reg.bibNumber,
          bibName: reg.bibName,
          tshirtSize: reg.tshirtSize,
          gender: reg.gender,
          netAmount: reg.netAmount,
          paymentStatus: reg.paymentStatus,
          kitCollectedAt: reg.kitCollectedAt ? reg.kitCollectedAt.toISOString() : null,
          createdAt: u.createdAt.toISOString(),
        };
      }
      return {
        userId: u.id,
        fullName: `${u.firstName} ${u.lastName}`.trim(),
        email: u.email,
        phone: u.phone,
        entryStatus: 'NOT_ENTERED' as const,
        registrationNumber: null,
        distance: null,
        raceTitle: null,
        bibNumber: null,
        bibName: u.runnerDraft?.bibName ?? '',
        tshirtSize: u.runnerDraft?.tshirtSize ?? '',
        gender: u.runnerDraft?.gender ?? '',
        netAmount: 0,
        paymentStatus: null,
        kitCollectedAt: null,
        createdAt: u.createdAt.toISOString(),
      };
    });

    return {
      organisation: {
        userId: org.id,
        name: orgName,
        role: org.role,
        accountStatus: org.status,
        maxRunnerQuota,
      },
      summary: {
        total: runners.length,
        notEntered: runners.filter((r) => r.entryStatus === 'NOT_ENTERED').length,
        paymentPending: runners.filter((r) => r.entryStatus === 'PAYMENT_PENDING').length,
        paid: runners.filter((r) => r.entryStatus === 'PAID').length,
      },
      runners,
    };
  }

  /** Directly update maxRunnerQuota for a Team, School, or Corporate account without requiring an appeal. */
  async updateGroupQuota(orgUserId: string, maxRunnerQuota: number, actor: AdminActor) {
    if (!Number.isInteger(maxRunnerQuota) || maxRunnerQuota < 1 || maxRunnerQuota > 5000) {
      throw new BadRequestException('Max runner quota must be a whole number between 1 and 5000.');
    }
    const org = await this.prisma.user.findUnique({
      where: { id: orgUserId },
      select: {
        id: true,
        teamProfile: { select: { id: true, teamName: true, maxRunnerQuota: true } },
        schoolProfile: { select: { id: true, schoolName: true, maxRunnerQuota: true } },
        corporateProfile: { select: { id: true, companyName: true, maxRunnerQuota: true } },
      },
    });
    if (!org || (!org.teamProfile && !org.schoolProfile && !org.corporateProfile)) {
      throw new NotFoundException('Team, school, or corporate organisation not found.');
    }
    let orgName = '';
    if (org.teamProfile) {
      orgName = org.teamProfile.teamName;
      await this.prisma.teamProfile.update({ where: { id: org.teamProfile.id }, data: { maxRunnerQuota } });
    } else if (org.schoolProfile) {
      orgName = org.schoolProfile.schoolName;
      await this.prisma.schoolProfile.update({ where: { id: org.schoolProfile.id }, data: { maxRunnerQuota } });
    } else if (org.corporateProfile) {
      orgName = org.corporateProfile.companyName;
      await this.prisma.corporateProfile.update({ where: { id: org.corporateProfile.id }, data: { maxRunnerQuota } });
    }
    await this.recordAuditLog(actor, 'UPDATE_GROUP_QUOTA', 'GROUP', `Set runner quota for ${orgName} to ${maxRunnerQuota}`, orgUserId);
    await this.notifications?.notifyUser({
      userId: org.id,
      category: 'APPROVAL',
      title: 'Runner quota updated',
      message: `Your organisation's runner limit has been set to ${maxRunnerQuota} by Admin.`,
      href: '/dashboard',
    });
    return { userId: org.id, maxRunnerQuota };
  }

  /** Suspend or reactivate a Team, School, or Corporate account. */
  async updateGroupStatus(orgUserId: string, status: 'ACTIVE' | 'SUSPENDED', reason: string | undefined, actor: AdminActor) {
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
      throw new BadRequestException('Status must be ACTIVE or SUSPENDED.');
    }
    const org = await this.prisma.user.findUnique({
      where: { id: orgUserId },
      select: {
        id: true,
        status: true,
        teamProfile: { select: { teamName: true } },
        schoolProfile: { select: { schoolName: true } },
        corporateProfile: { select: { companyName: true } },
      },
    });
    if (!org || (!org.teamProfile && !org.schoolProfile && !org.corporateProfile)) {
      throw new NotFoundException('Team, school, or corporate organisation not found.');
    }
    const orgName = org.teamProfile?.teamName || org.schoolProfile?.schoolName || org.corporateProfile?.companyName || orgUserId;
    await this.prisma.user.update({ where: { id: orgUserId }, data: { status } });
    const note = reason?.trim() ? ` (${reason.trim()})` : '';
    await this.recordAuditLog(actor, status === 'SUSPENDED' ? 'SUSPEND_GROUP' : 'REACTIVATE_GROUP', 'GROUP', `${orgName} set to ${status}${note}`, orgUserId);
    await this.notifications?.notifyUser({
      userId: org.id,
      category: 'SYSTEM',
      title: status === 'SUSPENDED' ? 'Organisation account suspended' : 'Organisation account reactivated',
      message:
        status === 'SUSPENDED'
          ? `Your organisation account has been suspended by Admin${note}. Contact support if you need help.`
          : `Your organisation account is active again.`,
      href: '/dashboard',
    });
    return { userId: org.id, status };
  }

  /**
   * A sponsor application the organisers want to talk about before deciding: it becomes "discussion", the sponsor
   * keeps portal access and can message the organisers and receive terms. The account status is not changed.
   */
  private async discussSponsorApplication(type: ApplicationType, id: string, actor: AdminActor, note?: string) {
    if (type !== 'sponsor') throw new BadRequestException('Only sponsor applications can be marked for discussion.');
    const existing = await this.prisma.sponsorProfile.findUnique({ where: { id }, select: { id: true, userId: true, brandName: true, status: true } });
    if (!existing) throw new NotFoundException('Application not found.');
    if (existing.status === 'approved') throw new BadRequestException('This sponsor is already approved.');
    const text = note?.trim() || null;
    await this.prisma.$transaction(async (tx) => {
      await tx.sponsorProfile.update({ where: { id }, data: { status: 'discussion', decisionNote: text } });
      // A rejected sponsor brought back for discussion gets their account back (only an organiser suspension stays).
      if (existing.status === 'rejected') await applyReviewToUser(tx, existing.userId, 'ACTIVE', true);
    });
    await this.recordAuditLog(actor, 'DISCUSS_APPLICATION', 'SPONSOR', `sponsor application of ${existing.brandName} marked for discussion`, id);
    await logSponsorEvent(this.prisma, id, `Application marked "in discussion" by the organisers.${text ? ` Note: ${text}` : ''}`, 'APPLICATION', id);
    await this.notifications?.notifyUser({
      userId: existing.userId,
      category: 'APPROVAL',
      title: "Sponsor application: let's discuss",
      message: `The organisers would like to discuss your application before deciding.${text ? ` Note: ${text}` : ''} Reply from your Sponsorship page.`,
      href: '/dashboard/sponsor/deal',
    });
    return { success: true, type, id, status: 'discussion' };
  }

  /** Approve or reject a Corporate, School, Sponsor, Vendor, or Tourism application (with an optional note to the applicant). */
  async reviewApplication(type: ApplicationType, id: string, decision: ApplicationDecision, actor: AdminActor, note?: string) {
    if (decision === 'discuss') return this.discussSponsorApplication(type, id, actor, note);
    const text = note?.trim() || null;
    const profileStatus = decision === 'approve' ? 'approved' : 'rejected';
    const userStatus = decision === 'approve' ? ('ACTIVE' as const) : ('SUSPENDED' as const);
    let vendorRelease: { stallNumber: string | null; refundsFlagged: number } | null = null;

    const result = await orNotFound('Application', this.prisma.$transaction(async (tx) => {
      let userId: string;
      let wasRejected = false;
      if (type === 'corporate') {
        wasRejected = (await tx.corporateProfile.findUnique({ where: { id }, select: { status: true } }))?.status === 'rejected';
        const rec = await tx.corporateProfile.update({ where: { id }, data: { status: profileStatus } });
        userId = rec.userId;
      } else if (type === 'school') {
        wasRejected = (await tx.schoolProfile.findUnique({ where: { id }, select: { status: true } }))?.status === 'rejected';
        const rec = await tx.schoolProfile.update({ where: { id }, data: { status: profileStatus } });
        userId = rec.userId;
      } else if (type === 'sponsor') {
        wasRejected = (await tx.sponsorProfile.findUnique({ where: { id }, select: { status: true } }))?.status === 'rejected';
        const rec = await tx.sponsorProfile.update({ where: { id }, data: { status: profileStatus, decisionNote: text } });
        userId = rec.userId;
      } else if (type === 'vendor') {
        const before = await tx.vendorProfile.findUnique({ where: { id }, select: { status: true, expoStalls: { select: { id: true } } } });
        wasRejected = before?.status === 'rejected';
        if (decision === 'reject') {
          // A rejected vendor cannot keep a stall: it goes back on sale and any payment is flagged for refund.
          const released = await releaseVendorStall(tx, id, { refundReason: 'Vendor application rejected — refund the stall fee.' });
          vendorRelease = released;
        }
        // Approving a vendor who still holds a stall keeps them "stall_allocated", not plain "approved".
        const nextStatus = decision === 'approve' && (before?.expoStalls.length ?? 0) > 0 ? 'stall_allocated' : profileStatus;
        const rec = await tx.vendorProfile.update({ where: { id }, data: { status: nextStatus } });
        userId = rec.userId;
      } else if (type === 'tourism') {
        wasRejected = (await tx.tourismProfile.findUnique({ where: { id }, select: { status: true } }))?.status === 'rejected';
        const rec = await tx.tourismProfile.update({ where: { id }, data: { status: profileStatus } });
        userId = rec.userId;
      } else {
        throw new BadRequestException('Unsupported application type');
      }

      await applyReviewToUser(tx, userId, userStatus, wasRejected);
      return { success: true, type, id, status: profileStatus, userId };
    }));
    await this.recordAuditLog(actor, decision === 'approve' ? 'APPROVE_APPLICATION' : 'REJECT_APPLICATION', type.toUpperCase(), `${type} application ${profileStatus}`, id);
    const label = type.charAt(0).toUpperCase() + type.slice(1);
    const portalHref =
      type === 'vendor'
        ? '/dashboard/vendor'
        : type === 'sponsor'
          ? '/dashboard/sponsor'
          : type === 'tourism'
            ? '/dashboard/tourism'
            : type === 'corporate'
              ? '/dashboard/corporate'
              : '/dashboard/school';
    await this.notifications?.notifyUser({
      userId: result.userId,
      category: 'APPROVAL',
      title: decision === 'approve' ? `${label} application approved` : `${label} application rejected`,
      message:
        decision === 'approve'
          ? `Your ${type} application has been approved. You can now access your portal.${text ? ` Note: ${text}` : ''}`
          : `Your ${type} application was not approved.${text ? ` Reason: ${text}` : ' Please contact support for details.'}`,
      href: decision === 'approve' ? portalHref : '/dashboard',
    });
    if (type === 'sponsor') {
      await logSponsorEvent(this.prisma, id, `Application ${profileStatus} by the organisers.${text ? ` Note: ${text}` : ''}`, 'APPLICATION', id);
    }
    if (vendorRelease?.stallNumber || vendorRelease?.refundsFlagged) {
      await this.recordAuditLog(
        actor,
        'UNASSIGN_EXPO_STALL',
        'VENDOR',
        `Rejected vendor: stall ${vendorRelease.stallNumber ?? '—'} released, ${vendorRelease.refundsFlagged} payment(s) flagged for refund`,
        id,
      );
      if (vendorRelease.refundsFlagged) {
        await this.notifications?.notifyAdmins({
          category: 'PAYMENT',
          title: 'Refund needed: rejected vendor',
          message: `${vendorRelease.refundsFlagged} stall payment(s) of a rejected vendor must be refunded.`,
          href: '/admin/stall-payments',
        });
      }
    }
    return { success: true, type, id, status: profileStatus };
  }

  // Vendor stall allocation, stall inventory and stall payments live in AdminVendorsService.

  // -------------------------------------------------------------------------
  // Audit Helper
  // -------------------------------------------------------------------------

  async recordAuditLog(actor: AdminActor, action: string, targetType: string, summary: string, targetId?: string) {
    return this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: actor.role, action, targetType, targetId: targetId ?? null, summary: summary.slice(0, 400) },
    });
  }

  async listAuditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({ take: limit, orderBy: { createdAt: 'desc' } });
  }

  // -------------------------------------------------------------------------
  // Event Categories (/admin/events)
  // -------------------------------------------------------------------------

  async listEventCategories() {
    const count = await this.prisma.eventCategoryConfig.count();
    if (count === 0) {
      const hasHistory = await this.prisma.auditLog.count({ where: { targetType: 'EVENT' } });
      if (hasHistory === 0) {
        await this.prisma.eventCategoryConfig.createMany({
          data: [
            { distance: '42.2 KM', title: 'Full Marathon', fee: 1800, minAge: 18, startTime: '05:00', cutoffMinutes: 360, capacity: 1000, isTimed: true },
            { distance: '21.1 KM', title: 'Half Marathon', fee: 1400, minAge: 18, startTime: '05:30', cutoffMinutes: 210, capacity: 2500, isTimed: true },
            { distance: '10 KM', title: '10K Timed Run', fee: 900, minAge: 14, startTime: '06:00', cutoffMinutes: 120, capacity: 3000, isTimed: true },
            { distance: '5 KM', title: '5K Dream Run', fee: 600, minAge: 10, startTime: '06:30', cutoffMinutes: 90, capacity: 3000, isTimed: false },
            { distance: '3 KM', title: '3K Heritage Fun Run', fee: 400, minAge: 6, startTime: '07:00', cutoffMinutes: 60, capacity: 2000, isTimed: false },
          ],
        });
      }
    }
    const rows = await this.prisma.eventCategoryConfig.findMany({
      orderBy: { fee: 'desc' },
      include: { _count: { select: { registrations: true } } },
    });
    // Staff see how many registrations use each category (a category in use cannot be deleted).
    // The route path itself is heavy and only the route editor needs it (GET admin/events/:id/route); the list says
    // whether a route exists so staff can see which races still show the fallback image.
    return rows.map(({ _count, routePath, routePoints, ...c }) => ({
      ...c,
      registrationsCount: _count.registrations,
      hasRoute: Array.isArray(routePath) && routePath.length >= 2,
      routePointCount: Array.isArray(routePoints) ? routePoints.length : 0,
    }));
  }

  /**
   * Public list for the website (home page, races page, registration, organisation rosters): active
   * categories only, longest first, with the places still available and the registration window.
   * A category outside its window is still listed (the website shows "opens on" / "registration
   * closed") but `registrationState` says it takes no entries. Internal counts are not exposed.
   */
  async listPublicEventCategories(now: Date = new Date()) {
    const all = await this.listEventCategories();
    return all
      .filter((ev) => ev.isActive)
      .sort((a, b) => parseFloat(b.distance) - parseFloat(a.distance) || b.fee - a.fee)
      .map(({ registrationsCount, createdAt: _c, updatedAt: _u, mapsLink: _m, checkInRadiusM: _r, routeFileName: _rf, routePointCount: _rp, ...c }) => ({
        ...c,
        // Where the race starts, with a Google Maps directions link (null until staff set it).
        location: publicLocation(c),
        spotsLeft: Math.max(0, c.capacity - registrationsCount),
        registrationState: registrationState(c, now),
      }));
  }

  /**
   * The race location from the edit form. Coordinates sent with the form win; otherwise they are read from the
   * pasted Google Maps link. Clearing the link (with no coordinates) clears the location. Absent = keep.
   */
  private async locationFields(dto: UpsertEventCategoryDto): Promise<RaceLocationFields> {
    const out: RaceLocationFields = {};
    if (dto.locationName !== undefined) out.locationName = dto.locationName?.trim() || null;
    if (dto.locationDirections !== undefined) out.locationDirections = dto.locationDirections?.trim() || null;
    if (dto.checkInRadiusM !== undefined) out.checkInRadiusM = dto.checkInRadiusM;

    const link = dto.mapsLink === undefined ? undefined : dto.mapsLink?.trim() || null;
    if (link !== undefined) out.mapsLink = link;

    const latSent = dto.latitude !== undefined && dto.latitude !== null;
    const lngSent = dto.longitude !== undefined && dto.longitude !== null;
    if (latSent !== lngSent) throw new BadRequestException('Enter both latitude and longitude, or neither.');
    if (latSent && lngSent) {
      if (dto.latitude === 0 && dto.longitude === 0) throw new BadRequestException('Enter the real latitude and longitude of the race location.');
      out.latitude = dto.latitude;
      out.longitude = dto.longitude;
    } else if (link) {
      const point = await resolveMapsLink(link);
      out.latitude = point.latitude;
      out.longitude = point.longitude;
    } else if (link === null || dto.latitude === null || dto.longitude === null) {
      out.latitude = null;
      out.longitude = null;
    }
    return out;
  }

  async uploadEventImage(file: { buffer?: Buffer } | undefined): Promise<{ imageUrl: string }> {
    if (!this.storage?.configured) {
      throw new ServiceUnavailableException('Image upload is not set up yet. Please try again later.');
    }
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Choose an image to upload.');
    }
    if (file.buffer.length > MAX_EVENT_IMAGE_BYTES) {
      throw new BadRequestException('The image must be 5 MB or smaller.');
    }
    const image = detectImage(file.buffer);
    if (!image) {
      throw new BadRequestException('Use a JPEG, PNG or WebP image.');
    }
    const key = `events/${randomUUID()}.${image.ext}`;
    await this.storage.put('public', key, file.buffer, image.contentType);
    return { imageUrl: publicFileUrl(key)! };
  }

  async upsertEventCategory(dto: UpsertEventCategoryDto, actor: AdminActor) {
    // Explicit fields only (the body used to be spread straight into the create).
    const distance = dto.distance.trim();
    const fields = {
      distance,
      title: dto.title.trim(),
      fee: dto.fee,
      minAge: dto.minAge,
      startTime: dto.startTime,
      cutoffMinutes: dto.cutoffMinutes,
      capacity: dto.capacity,
      isTimed: dto.isTimed,
      isActive: dto.isActive,
      ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      ...(dto.terrain !== undefined ? { terrain: dto.terrain?.trim() || null } : {}),
      ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl?.trim() || null } : {}),
      ...(dto.perks !== undefined ? { perks: dto.perks.map((p) => p.trim()).filter(Boolean) } : {}),
      // Absent = keep the current value; null = no limit on that side.
      ...(dto.registrationOpensAt !== undefined ? { registrationOpensAt: dto.registrationOpensAt ? new Date(dto.registrationOpensAt) : null } : {}),
      ...(dto.registrationClosesAt !== undefined ? { registrationClosesAt: dto.registrationClosesAt ? new Date(dto.registrationClosesAt) : null } : {}),
      ...(await this.locationFields(dto)),
    };
    if (fields.registrationOpensAt && fields.registrationClosesAt && fields.registrationOpensAt >= fields.registrationClosesAt) {
      throw new BadRequestException('Registration must open before it closes.');
    }

    try {
      const rec = dto.id
        ? await orNotFound(
            'Race category',
            this.prisma.eventCategoryConfig.update({ where: { id: dto.id }, data: fields }),
          )
        : await this.prisma.eventCategoryConfig.upsert({
            where: { distance },
            create: fields,
            update: fields,
          });
      await this.recordAuditLog(actor, 'UPSERT_EVENT_CATEGORY', 'EVENT', `Saved ${rec.distance} (₹${rec.fee}, cap ${rec.capacity}, ${rec.isActive ? 'open' : 'paused'})`, rec.id);
      return rec;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(`Another category already uses distance "${distance}".`);
      }
      throw err;
    }
  }

  /**
   * Deletes a category nobody has registered for. A category with registrations cannot be deleted
   * (runner_registrations reference it with ON DELETE RESTRICT); staff pause it instead, which closes
   * registration and hides it from the website while keeping existing runners intact.
   */
  async deleteEventCategory(id: string, actor: AdminActor) {
    const inUse = await this.prisma.runnerRegistration.count({ where: { raceCategoryId: id } });
    if (inUse > 0) {
      throw new ConflictException(
        `${inUse} registration${inUse === 1 ? ' uses' : 's use'} this category, so it cannot be deleted. Pause it instead to close registration and hide it from the website.`,
      );
    }
    let rec;
    try {
      rec = await orNotFound('Race category', this.prisma.eventCategoryConfig.delete({ where: { id } }));
    } catch (err) {
      // A registration created between the check and the delete.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new ConflictException('This category now has registrations, so it cannot be deleted. Pause it instead.');
      }
      throw err;
    }
    await this.recordAuditLog(actor, 'DELETE_EVENT_CATEGORY', 'EVENT', `Deleted race category ${rec.distance} (${rec.title})`, rec.id);
    return { success: true, id: rec.id, distance: rec.distance };
  }

  // -------------------------------------------------------------------------
  // Payments & Ledger (/admin/payments)
  // -------------------------------------------------------------------------

  async listPayments(limit = 100) {
    return this.prisma.paymentTransaction.findMany({ take: limit, orderBy: { createdAt: 'desc' } });
  }

  /**
   * Payment analytics for one date range (India time). Everything is aggregated in PostgreSQL:
   * - ledger totals by status / source / method / race category (one GROUP BY),
   * - a frequency table of captured amounts, from which mean/median/mode/quantiles are exact,
   * - per-day sums, zero-filled and rolled up into weeks and months here,
   * - the same totals for the previous equally long period (period-over-period change),
   * - registration revenue straight from runner_registrations (confirmed payments only).
   * No row-level data leaves the database, so the cost stays flat as the ledger grows.
   */
  async getPaymentAnalytics(query: PaymentAnalyticsQueryDto = {}, now: Date = new Date()) {
    const earliest =
      !query.from && !query.to && query.range === 'all'
        ? (await this.prisma.paymentTransaction.aggregate({ _min: { createdAt: true } }))._min.createdAt
        : null;

    let range: ResolvedRange;
    try {
      range = resolveRange(query, now, earliest);
    } catch (err) {
      if (err instanceof AnalyticsRangeError) throw new BadRequestException(err.message);
      throw err;
    }
    const prev = previousRange(range);
    const inRange = { gte: range.start, lt: range.end };
    // Registrations count on the day they were paid; rows from before payments existed have no paidAt.
    const paidInRange: Prisma.RunnerRegistrationWhereInput = {
      paymentStatus: 'CONFIRMED',
      OR: [{ paidAt: inRange }, { paidAt: null, createdAt: inRange }],
    };

    const [groups, amountFreq, dailyRows, prevGroups, regTotals, regByCategory, categories] = await Promise.all([
      this.prisma.paymentTransaction.groupBy({
        by: ['status', 'distance', 'method'],
        where: { createdAt: inRange },
        _count: { _all: true },
        _sum: { amount: true, gstAmount: true },
      }),
      this.prisma.paymentTransaction.groupBy({
        by: ['amount'],
        where: { createdAt: inRange, status: 'CAPTURED' },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ day: string; status: string; count: number; amount: bigint | number }>>(Prisma.sql`
        SELECT to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS day,
               status,
               COUNT(*)::int AS count,
               COALESCE(SUM(amount), 0)::bigint AS amount
          FROM payment_transactions
         WHERE created_at >= ${range.start} AND created_at < ${range.end}
           AND status IN ('CAPTURED', 'REFUNDED')
         GROUP BY 1, 2`),
      prev
        ? this.prisma.paymentTransaction.groupBy({
            by: ['status'],
            where: { createdAt: { gte: prev.start, lt: prev.end } },
            _count: { _all: true },
            _sum: { amount: true },
          })
        : Promise.resolve(null),
      this.prisma.runnerRegistration.aggregate({
        where: paidInRange,
        _count: { _all: true },
        _sum: { netAmount: true, grossAmount: true, baseFee: true, discountAmount: true },
      }),
      this.prisma.runnerRegistration.groupBy({
        by: ['raceCategoryId'],
        where: paidInRange,
        _count: { _all: true },
        _sum: { netAmount: true },
      }),
      this.prisma.eventCategoryConfig.findMany({ select: { id: true, distance: true, title: true } }),
    ]);

    // ---- ledger totals and splits
    const amountOf = (g: { _sum: { amount: number | null } }) => g._sum.amount ?? 0;
    const countOf = (g: { _count: { _all: number } }) => g._count._all;
    const tally = () => ({ amount: 0, count: 0 });
    const statusTotals = new Map<string, { amount: number; count: number }>();
    const sources = new Map<RevenueSource, { amount: number; count: number; gst: number }>();
    const methods = new Map<string, { amount: number; count: number }>();
    const ledgerCategories = new Map<string, { amount: number; count: number }>();
    let gstCaptured = 0;

    for (const g of groups) {
      const status = (g.status || 'UNKNOWN').toUpperCase();
      const s = statusTotals.get(status) ?? tally();
      s.amount += amountOf(g);
      s.count += countOf(g);
      statusTotals.set(status, s);
      if (status !== 'CAPTURED') continue;

      const source = sourceOf(g.distance);
      const src = sources.get(source) ?? { amount: 0, count: 0, gst: 0 };
      src.amount += amountOf(g);
      src.count += countOf(g);
      src.gst += g._sum.gstAmount ?? 0;
      sources.set(source, src);
      gstCaptured += g._sum.gstAmount ?? 0;

      const method = methodLabel(g.method);
      const m = methods.get(method) ?? tally();
      m.amount += amountOf(g);
      m.count += countOf(g);
      methods.set(method, m);

      if (source === 'RACE_ENTRIES') {
        const label = g.distance?.trim() || 'Not specified';
        const c = ledgerCategories.get(label) ?? tally();
        c.amount += amountOf(g);
        c.count += countOf(g);
        ledgerCategories.set(label, c);
      }
    }

    const captured = statusTotals.get('CAPTURED') ?? tally();
    const refunded = statusTotals.get('REFUNDED') ?? tally();
    const pending = statusTotals.get('PENDING') ?? tally();
    const tourism = sources.get('TOURISM') ?? { amount: 0, count: 0, gst: 0 };
    const collected = captured.amount + refunded.amount;
    const organiserRevenue = captured.amount - tourism.amount;
    const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
    const sorted = <T extends { amount: number }>(entries: Array<[string, T]>) =>
      entries.map(([label, v]) => ({ label, ...v, share: share(v.amount, captured.amount) })).sort((a, b) => b.amount - a.amount);

    let previous: { captured: number; capturedCount: number; refunded: number } | null = null;
    if (prev && prevGroups) {
      const by = (status: string) => prevGroups.find((g) => (g.status || '').toUpperCase() === status);
      const pc = by('CAPTURED');
      const pr = by('REFUNDED');
      previous = { captured: pc ? amountOf(pc) : 0, capturedCount: pc ? countOf(pc) : 0, refunded: pr ? amountOf(pr) : 0 };
    }

    // ---- time series
    const daily = dailySeries(
      dailyRows.map((r) => ({ day: r.day, status: r.status, count: Number(r.count), amount: Number(r.amount) })),
      range.from,
      range.to,
    );

    // ---- registrations (exact, from runner_registrations)
    const categoryById = new Map(categories.map((c) => [c.id, c]));
    const regNet = regTotals._sum.netAmount ?? 0;
    const regGross = regTotals._sum.grossAmount ?? 0;
    const regCount = regTotals._count._all;

    return {
      range: {
        key: range.key,
        from: range.from,
        to: range.to,
        days: range.days,
        timeZone: 'Asia/Kolkata',
        previous: prev ? { from: prev.from, to: prev.to } : null,
      },
      totals: {
        /** All money received in the range: captured plus later refunded. */
        collected,
        /** Captured (kept) amount: collected minus refunds. */
        captured: captured.amount,
        capturedCount: captured.count,
        gst: gstCaptured,
        capturedExGst: Math.max(0, captured.amount - gstCaptured),
        /** Captured minus tourism money held for partners. */
        organiserRevenue,
        organiserRevenueExGst: Math.max(0, organiserRevenue - (gstCaptured - tourism.gst)),
        partnerPassThrough: tourism.amount,
        refunded: refunded.amount,
        refundedCount: refunded.count,
        refundRatePct: share(refunded.amount, collected),
        pending: pending.amount,
        pendingCount: pending.count,
        transactions: [...statusTotals.values()].reduce((s, v) => s + v.count, 0),
      },
      previous,
      change: {
        captured: pctChange(captured.amount, previous?.captured),
        capturedCount: pctChange(captured.count, previous?.capturedCount),
        refunded: pctChange(refunded.amount, previous?.refunded),
      },
      stats: distributionStats(amountFreq.map((f) => ({ amount: f.amount, count: f._count._all }))),
      series: {
        daily: range.days <= MAX_DAILY_POINTS ? daily : null,
        weekly: weeklySeries(daily),
        monthly: monthlySeries(daily),
      },
      bySource: REVENUE_SOURCES.filter((s) => sources.has(s)).map((s) => {
        const v = sources.get(s)!;
        return { key: s, label: SOURCE_LABELS[s], amount: v.amount, count: v.count, share: share(v.amount, captured.amount) };
      }).sort((a, b) => b.amount - a.amount),
      byMethod: sorted([...methods.entries()]),
      byCategory: sorted([...ledgerCategories.entries()]),
      byStatus: [...statusTotals.entries()]
        .map(([status, v]) => ({ status, ...v }))
        .sort((a, b) => b.amount - a.amount),
      registrations: {
        count: regCount,
        net: regNet,
        gross: regGross,
        baseFees: regTotals._sum.baseFee ?? 0,
        addOns: Math.max(0, regGross - (regTotals._sum.baseFee ?? 0)),
        discounts: regTotals._sum.discountAmount ?? 0,
        averageNet: regCount > 0 ? Math.round(regNet / regCount) : 0,
        byCategory: regByCategory
          .map((r) => {
            const cat = categoryById.get(r.raceCategoryId);
            const net = r._sum.netAmount ?? 0;
            return { label: cat?.distance ?? 'Deleted category', title: cat?.title ?? null, count: r._count._all, net, share: share(net, regNet) };
          })
          .sort((a, b) => b.net - a.net),
      },
      generatedAt: now.toISOString(),
    };
  }

  async createPayment(dto: CreatePaymentDto, actor: AdminActor) {
    const rec = await this.prisma.paymentTransaction.create({
      data: {
        registrationNumber: dto.registrationNumber?.trim() || null,
        payerName: dto.payerName.trim(),
        payerEmail: dto.payerEmail.trim().toLowerCase(),
        distance: dto.distance?.trim() || null,
        amount: dto.amount,
        gstAmount: dto.gstAmount ?? 0,
        method: dto.method?.trim() || 'MANUAL',
        referenceCode: dto.referenceCode?.trim() || null,
        status: dto.status ?? 'CAPTURED',
        notes: dto.notes?.trim() || null,
      },
    });
    await this.recordAuditLog(actor, 'CREATE_PAYMENT', 'PAYMENT', `Recorded ₹${rec.amount} (${rec.status}) for ${rec.payerName}`, rec.id);
    return rec;
  }

  async updatePaymentStatus(id: string, status: 'CAPTURED' | 'PENDING' | 'REFUNDED', actor: AdminActor) {
    const rec = await orNotFound('Payment', this.prisma.paymentTransaction.update({ where: { id }, data: { status } }));
    await this.recordAuditLog(actor, 'UPDATE_PAYMENT_STATUS', 'PAYMENT', `₹${rec.amount} from ${rec.payerName} marked ${status}`, id);
    return rec;
  }

  // -------------------------------------------------------------------------
  // Media Assets (/admin/media)
  // -------------------------------------------------------------------------

  async listMediaAssets() {
    return this.prisma.mediaAsset.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createMediaAsset(dto: CreateMediaDto, actor: AdminActor) {
    const rec = await this.prisma.mediaAsset.create({
      data: {
        title: dto.title.trim(),
        category: dto.category.trim() || 'PHOTO',
        url: dto.url.trim(),
        caption: dto.caption?.trim() || null,
        isPublished: dto.isPublished ?? true,
      },
    });
    await this.recordAuditLog(actor, 'CREATE_MEDIA', 'MEDIA', `Added media "${rec.title}"`, rec.id);
    return rec;
  }

  async toggleMediaAsset(id: string, isPublished: boolean, actor: AdminActor) {
    const rec = await orNotFound('Media asset', this.prisma.mediaAsset.update({ where: { id }, data: { isPublished } }));
    await this.recordAuditLog(actor, 'TOGGLE_MEDIA', 'MEDIA', `Media "${rec.title}" ${isPublished ? 'published' : 'hidden'}`, id);
    return rec;
  }

  // -------------------------------------------------------------------------
  // CMS Content Blocks (/admin/cms)
  // -------------------------------------------------------------------------

  async listCmsBlocks() {
    const count = await this.prisma.cmsBlock.count();
    if (count === 0) {
      await this.prisma.cmsBlock.createMany({
        data: [
          { slug: 'hero-announcement', title: 'Homepage Hero Announcement', section: 'HOMEPAGE', content: 'Registrations open for Rajgir Heritage Marathon 2027 — Run through ancient Nalanda & Rajgir hills.', isPublished: true },
          { slug: 'expo-pickup-banner', title: 'Expo Kit Pickup Notice', section: 'EXPO', content: 'Collect your Bib and Race Kit at Rajgir Convention Centre. Strictly no race-morning kit distribution.', isPublished: true },
          { slug: 'race-day-advisory', title: 'Race Day Weather & Hydration Advisory', section: 'RACE_DAY', content: 'Hydration & medical booths are stationed every 2.5 km along the course.', isPublished: true },
        ],
      });
    }
    return this.prisma.cmsBlock.findMany({ orderBy: { updatedAt: 'desc' } });
  }

  async upsertCmsBlock(dto: UpsertCmsBlockDto, actor: AdminActor) {
    const fields = {
      title: dto.title.trim(),
      section: dto.section.trim() || 'HOMEPAGE',
      content: dto.content.trim(),
      isPublished: dto.isPublished,
      updatedByEmail: actor.email,
    };
    const rec = await this.prisma.cmsBlock.upsert({
      where: { slug: dto.slug },
      create: { slug: dto.slug, ...fields },
      update: fields,
    });
    await this.recordAuditLog(actor, 'UPSERT_CMS', 'CMS', `Saved CMS block "${rec.slug}"`, rec.id);
    return rec;
  }

  // -------------------------------------------------------------------------
  // Notification Campaigns (/admin/notifications)
  // -------------------------------------------------------------------------

  async listNotificationCampaigns() {
    return this.prisma.notificationCampaign.findMany({ orderBy: { createdAt: 'desc' } });
  }

  private async resolveCampaignAudience(audience: string): Promise<{ userIds: string[]; href: string }> {
    if (audience === 'ALL_RUNNERS') {
      const [regs, drafts] = await Promise.all([
        this.prisma.runnerRegistration.findMany({ select: { userId: true }, distinct: ['userId'] }),
        this.prisma.runnerDraft.findMany({ select: { userId: true } }),
      ]);
      return {
        userIds: Array.from(new Set([...regs.map((r) => r.userId), ...drafts.map((d) => d.userId)])),
        href: '/dashboard/runner',
      };
    }
    if (audience === 'RUNNERS_AWAITING_RACE') {
      const drafts = await this.prisma.runnerDraft.findMany({ select: { userId: true } });
      return { userIds: drafts.map((d) => d.userId), href: '/dashboard/runner/race' };
    }
    if (audience === 'VOLUNTEERS') {
      const vols = await this.prisma.volunteer.findMany({ where: { userId: { not: null } }, select: { userId: true } });
      return {
        userIds: vols.map((v) => v.userId).filter((id): id is string => Boolean(id)),
        href: '/dashboard/volunteer',
      };
    }
    const users = await this.prisma.user.findMany({ select: { id: true } });
    return { userIds: users.map((u) => u.id), href: '/dashboard' };
  }

  /** Only accounts that can still sign in get broadcasts (never suspended ones). */
  private async reachableUserIds(userIds: string[]): Promise<string[]> {
    const unique = Array.from(new Set(userIds));
    const reachable: string[] = [];
    for (let i = 0; i < unique.length; i += CAMPAIGN_BATCH) {
      const rows = await this.prisma.user.findMany({
        where: { id: { in: unique.slice(i, i + CAMPAIGN_BATCH) }, status: { not: 'SUSPENDED' } },
        select: { id: true },
      });
      reachable.push(...rows.map((r) => r.id));
    }
    return reachable;
  }

  /** Writes the in-app notifications in batches; returns how many were created. */
  private async deliverInApp(userIds: string[], title: string, message: string, href: string): Promise<number> {
    if (!this.notifications) throw new ServiceUnavailableException('Notifications are not available right now. Please try again.');
    let delivered = 0;
    for (let i = 0; i < userIds.length; i += CAMPAIGN_BATCH) {
      const res = await this.notifications.notifyUsers({ userIds: userIds.slice(i, i + CAMPAIGN_BATCH), category: 'SYSTEM', title, message, href });
      delivered += res.count;
    }
    return delivered;
  }

  /** Saves an in-app broadcast as a draft and, with sendNow, delivers it straight away. */
  async createNotificationCampaign(dto: CreateNotificationDto, actor: AdminActor) {
    const { userIds } = await this.resolveCampaignAudience(dto.audience);
    const rec = await this.prisma.notificationCampaign.create({
      data: {
        title: dto.title.trim(),
        channel: dto.channel,
        audience: dto.audience,
        message: dto.message.trim(),
        recipientCount: userIds.length,
        status: 'DRAFT',
        createdByEmail: actor.email,
        sentAt: null,
      },
    });
    await this.recordAuditLog(actor, 'CREATE_CAMPAIGN', 'NOTIFICATION', `Created "${rec.title}" (${rec.channel}, ${userIds.length} recipients)`, rec.id);
    return dto.sendNow ? this.sendNotificationCampaign(rec.id, actor) : rec;
  }

  /**
   * Sends a broadcast exactly once. The campaign is claimed (DRAFT/QUEUED -> SENDING) before any
   * notification is written, so a double click or two admins can never send it twice. It is marked
   * SENT only after the notifications exist; if delivery fails it goes back to DRAFT.
   */
  async sendNotificationCampaign(id: string, actor: AdminActor) {
    const existing = await this.prisma.notificationCampaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Notification campaign not found');
    if (!BROADCAST_CHANNELS.includes(existing.channel)) {
      throw new BadRequestException('Only in-app broadcasts can be sent right now.');
    }
    const claimed = await this.prisma.notificationCampaign.updateMany({
      where: { id, status: { in: ['DRAFT', 'QUEUED'] } },
      data: { status: 'SENDING' },
    });
    if (claimed.count === 0) throw new ConflictException('This broadcast has already been sent.');

    try {
      const audience = await this.resolveCampaignAudience(existing.audience);
      const userIds = await this.reachableUserIds(audience.userIds);
      const delivered = await this.deliverInApp(userIds, existing.title, existing.message, audience.href);
      if (userIds.length > 0 && delivered === 0) {
        throw new ServiceUnavailableException('The broadcast could not be delivered. Please try again.');
      }
      const updated = await this.prisma.notificationCampaign.update({
        where: { id },
        data: { status: 'SENT', sentAt: new Date(), recipientCount: delivered },
      });
      await this.recordAuditLog(actor, 'SEND_CAMPAIGN', 'NOTIFICATION', `Sent "${updated.title}" to ${delivered} recipients`, id);
      return updated;
    } catch (err) {
      await this.prisma.notificationCampaign.update({ where: { id }, data: { status: 'DRAFT' } }).catch(() => undefined);
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // Support Tickets (/admin/support)
  // -------------------------------------------------------------------------

  async listSupportTickets() {
    // The requester's photo comes from their account (guest tickets have none, so the screen shows initials).
    const tickets = await this.prisma.supportTicket.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { avatarKey: true } } },
    });
    return tickets.map(({ user, ...ticket }) => ({ ...ticket, requesterAvatarUrl: publicFileUrl(user?.avatarKey) }));
  }

  /** Next ticket number, TKT-000001 upwards (the old Date.now()-based number could repeat). */
  private async nextTicketNumber(): Promise<string> {
    const last = await this.prisma.supportTicket.findFirst({
      where: { ticketNumber: { startsWith: 'TKT-' } },
      orderBy: { createdAt: 'desc' },
      select: { ticketNumber: true },
    });
    const n = Number(last?.ticketNumber.replace(/\D/g, '') ?? 0);
    return `TKT-${String((Number.isFinite(n) ? n : 0) + 1).padStart(6, '0')}`;
  }

  async createSupportTicket(dto: CreateSupportTicketDto, actor: AdminActor) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ticketNumber = await this.nextTicketNumber();
      try {
        const rec = await this.prisma.supportTicket.create({
          data: {
            ticketNumber,
            requesterName: dto.requesterName.trim(),
            requesterEmail: dto.requesterEmail.trim().toLowerCase(),
            category: dto.category.trim() || 'GENERAL',
            subject: dto.subject.trim(),
            message: dto.message.trim(),
            priority: dto.priority ?? 'NORMAL',
            status: 'OPEN',
          },
        });
        await this.recordAuditLog(actor, 'CREATE_TICKET', 'SUPPORT', `Opened ${ticketNumber}: ${rec.subject}`, rec.id);
        return rec;
      } catch (err) {
        // Two tickets created at the same moment: take the next number.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
    }
    throw new BadRequestException('Could not create the ticket. Please try again.');
  }

  /** Changes only the fields that were sent; an empty assignedTo clears the assignee. */
  async updateSupportTicket(id: string, dto: UpdateSupportTicketDto, actor: AdminActor) {
    const data: Prisma.SupportTicketUpdateInput = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.assignedTo !== undefined) data.assignedTo = dto.assignedTo.trim() || null;
    if (dto.resolutionNote !== undefined) data.resolutionNote = dto.resolutionNote.trim() || null;
    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update.');

    const rec = await orNotFound('Support ticket', this.prisma.supportTicket.update({ where: { id }, data }));
    await this.recordAuditLog(actor, 'UPDATE_TICKET', 'SUPPORT', `Ticket ${rec.ticketNumber} -> ${rec.status}`, id);
    if (rec.userId) {
      await this.notifications?.notifyUser({
        userId: rec.userId,
        category: 'SYSTEM',
        title: `Support ticket ${rec.ticketNumber} updated`,
        message: `Status changed to ${rec.status}${rec.resolutionNote ? `: ${rec.resolutionNote}` : '.'}`,
        href: supportHrefForRole(rec.requesterRole),
      });
    }
    return rec;
  }

  // -------------------------------------------------------------------------
  // Admin Permissions & Roles (/admin/permissions, /admin/roles)
  // -------------------------------------------------------------------------

  async listAdminProfiles() {
    return this.prisma.adminProfile.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, role: true, status: true } } },
    });
  }

  async updateAdminPermissions(id: string, dto: UpdateAdminPermissionsDto, actor: AdminActor) {
    const flags = [
      'isActive',
      'canManageRunners',
      'canAllotBibs',
      'canManageVolunteers',
      'canManageInfluencers',
      'canManageGroups',
      'canManagePartners',
      'canManageIncidents',
    ] as const;
    const data: Prisma.AdminProfileUpdateInput = {};
    if (dto.designation !== undefined) data.designation = dto.designation.trim();
    for (const flag of flags) if (dto[flag] !== undefined) data[flag] = dto[flag];
    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update.');

    const rec = await orNotFound(
      'Admin profile',
      this.prisma.adminProfile.update({
        where: { id },
        data,
        include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, role: true, status: true } } },
      }),
    );
    const changed = Object.entries(data)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ');
    await this.recordAuditLog(actor, 'UPDATE_ADMIN_PERMISSIONS', 'ADMIN', `Permissions for ${rec.user.email}: ${changed}`, id);
    return rec;
  }

  // -------------------------------------------------------------------------
  // Platform Settings (/admin/settings)
  // -------------------------------------------------------------------------

  async listSettings() {
    // Adds any setting that is missing; a value staff have saved is never overwritten.
    await this.prisma.platformSetting.createMany({
      skipDuplicates: true,
      data: [
        ...EVENT_SETTING_DEFAULTS.map((s) => ({ ...s, category: 'EVENT' })),
        { key: 'registration_open', value: 'true', category: 'FEATURES', description: 'Allow new runner registrations' },
        { key: 'group_max_quota', value: '50', category: 'QUOTA', description: 'Default runner cap before 50+ appeal' },
        { key: 'support_email', value: 'help@rajgirmarathon.com', category: 'CONTACT', description: 'Official runner helpdesk email' },
      ],
    });
    return this.prisma.platformSetting.findMany({ orderBy: { category: 'asc' } });
  }

  async upsertSetting(dto: UpsertSettingDto, actor: AdminActor) {
    const cleanKey = dto.key.trim();
    const cleanValue = dto.value.trim();
    const invalid = eventSettingError(cleanKey, cleanValue);
    if (invalid) throw new BadRequestException(invalid);

    if (cleanKey.startsWith('bib_range_')) {
      const targetDistance = cleanKey.slice('bib_range_'.length);
      const targetNorm = normalizeDistanceKey(targetDistance);
      const targetRange = resolveBibRange(targetDistance, cleanValue);

      const [races, savedRanges] = await Promise.all([
        this.prisma.eventCategoryConfig.findMany({ select: { distance: true } }),
        this.prisma.platformSetting.findMany({ where: { key: { startsWith: 'bib_range_' } }, select: { key: true, value: true } }),
      ]);
      const matchesAnyRace =
        races.length === 0 ||
        races.some((r) => bibRangeKeyAliases(r.distance).some((alias) => alias.toUpperCase() === cleanKey.toUpperCase()));
      if (!matchesAnyRace) {
        throw new BadRequestException(
          `Setting "${cleanKey}" does not match any race category. Use one of: ${races.map((r) => bibRangeKeyAliases(r.distance)[0]).join(', ')}.`,
        );
      }
      const overrideMap = new Map(savedRanges.map((s) => [normalizeDistanceKey(s.key.slice('bib_range_'.length)), s.value]));

      for (const r of races) {
        const otherNorm = normalizeDistanceKey(r.distance);
        if (otherNorm === targetNorm) continue;
        const otherRange = resolveBibRange(r.distance, overrideMap.get(otherNorm));
        const overlaps = targetRange.start <= otherRange.end && otherRange.start <= targetRange.end;
        if (overlaps) {
          throw new BadRequestException(
            `${cleanKey} (${targetRange.start}–${targetRange.end}) overlaps with ${r.distance} (${otherRange.start}–${otherRange.end}).`,
          );
        }
      }
      for (const s of savedRanges) {
        const otherDist = s.key.slice('bib_range_'.length);
        const otherNorm = normalizeDistanceKey(otherDist);
        if (otherNorm === targetNorm) continue;
        const otherRange = resolveBibRange(otherDist, s.value);
        const overlaps = targetRange.start <= otherRange.end && otherRange.start <= targetRange.end;
        if (overlaps) {
          throw new BadRequestException(
            `${cleanKey} (${targetRange.start}–${targetRange.end}) overlaps with ${s.key} (${otherRange.start}–${otherRange.end}).`,
          );
        }
      }
    }

    const rec = await this.prisma.platformSetting.upsert({
      where: { key: cleanKey },
      create: {
        key: cleanKey,
        value: cleanValue,
        category: dto.category?.trim() || 'GENERAL',
        description: dto.description?.trim() || null,
      },
      update: {
        value: dto.value.trim(),
        ...(dto.category ? { category: dto.category.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      },
    });
    await this.recordAuditLog(actor, 'UPDATE_SETTING', 'SETTING', `Set ${rec.key} = ${rec.value}`, rec.key);
    return rec;
  }

  async deleteSetting(key: string, actor: AdminActor) {
    const cleanKey = key.trim();
    if (!cleanKey) throw new BadRequestException('Setting key is required.');
    const rec = await orNotFound('Setting', this.prisma.platformSetting.delete({ where: { key: cleanKey } }));
    await this.recordAuditLog(actor, 'DELETE_SETTING', 'SETTING', `Deleted setting ${rec.key} (was "${rec.value}")`, rec.key);
    return { deleted: true, key: rec.key };
  }

  async updatePayment(id: string, dto: UpdatePaymentDto, actor: AdminActor) {
    const existing = await this.prisma.paymentTransaction.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Payment not found.');
    const rec = await this.prisma.paymentTransaction.update({
      where: { id },
      data: {
        ...(dto.registrationNumber !== undefined ? { registrationNumber: dto.registrationNumber?.trim() || null } : {}),
        ...(dto.payerName !== undefined ? { payerName: dto.payerName.trim() } : {}),
        ...(dto.payerEmail !== undefined ? { payerEmail: dto.payerEmail.trim().toLowerCase() } : {}),
        ...(dto.distance !== undefined ? { distance: dto.distance?.trim() || null } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.gstAmount !== undefined ? { gstAmount: dto.gstAmount } : {}),
        ...(dto.method !== undefined ? { method: dto.method.trim() } : {}),
        ...(dto.referenceCode !== undefined ? { referenceCode: dto.referenceCode?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });
    await this.recordAuditLog(
      actor,
      'UPDATE_PAYMENT',
      'PAYMENT',
      `Updated payment ${rec.id} (was ₹${existing.amount} ${existing.method} ${existing.status} → ₹${rec.amount} ${rec.method} ${rec.status})`,
      rec.id,
    );
    return rec;
  }

  async deletePayment(id: string, actor: AdminActor) {
    const existing = await this.prisma.paymentTransaction.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Payment not found.');
    await this.prisma.paymentTransaction.delete({ where: { id } });
    await this.recordAuditLog(
      actor,
      'DELETE_PAYMENT',
      'PAYMENT',
      `Deleted payment ${id} (payer=${existing.payerEmail}, amount=₹${existing.amount}, method=${existing.method}, status=${existing.status}, ref=${existing.referenceCode ?? 'none'})`,
      id,
    );
    return { deleted: true };
  }

  async deleteMediaAsset(id: string, actor: AdminActor) {
    const rec = await orNotFound('Media asset', this.prisma.mediaAsset.delete({ where: { id } }));
    await this.recordAuditLog(actor, 'DELETE_MEDIA', 'MEDIA', `Deleted media asset "${rec.title}"`, id);
    return { deleted: true };
  }

  async deleteCmsBlock(id: string, actor: AdminActor) {
    const rec = await orNotFound('CMS block', this.prisma.cmsBlock.delete({ where: { id } }));
    await this.recordAuditLog(actor, 'DELETE_CMS_BLOCK', 'CMS', `Deleted CMS block "${rec.slug}"`, id);
    return { deleted: true };
  }

  async updateNotificationCampaign(id: string, dto: UpdateNotificationDto, actor: AdminActor) {
    const existing = await this.prisma.notificationCampaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Notification campaign not found.');
    if (existing.status === 'SENT') {
      throw new ConflictException('Already-sent campaigns cannot be edited. Create a new campaign instead.');
    }
    const rec = await this.prisma.notificationCampaign.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
        ...(dto.channel !== undefined ? { channel: dto.channel } : {}),
        ...(dto.audience !== undefined ? { audience: dto.audience.trim() } : {}),
        ...(dto.scheduledAt !== undefined ? { scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null } : {}),
      },
    });
    await this.recordAuditLog(actor, 'UPDATE_NOTIFICATION', 'NOTIFICATION', `Updated draft campaign "${rec.title}"`, id);
    return rec;
  }

  async deleteNotificationCampaign(id: string, actor: AdminActor) {
    const rec = await orNotFound('Notification campaign', this.prisma.notificationCampaign.delete({ where: { id } }));
    await this.recordAuditLog(actor, 'DELETE_NOTIFICATION', 'NOTIFICATION', `Deleted campaign "${rec.title}" (${rec.status})`, id);
    return { deleted: true };
  }

  async deleteSupportTicket(id: string, actor: AdminActor) {
    const rec = await orNotFound('Support ticket', this.prisma.supportTicket.delete({ where: { id } }));
    await this.recordAuditLog(actor, 'DELETE_SUPPORT_TICKET', 'SUPPORT', `Deleted ticket ${rec.ticketNumber} (${rec.subject})`, id);
    return { deleted: true };
  }
}
