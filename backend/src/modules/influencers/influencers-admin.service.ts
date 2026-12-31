import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminActor, AdminService } from '../admin/admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, displayName, withIdentity } from '../users/users.service';
import type {
  AdminCreateInfluencerDto,
  AdminReferralAccessDto,
  AdminUpdateInfluencerDto,
  AdminUpdateSocialAccountDto,
  CreateReferralLinkDto,
  ReviewInfluencerDto,
  SocialAccountDto,
  UpdateReferralLinkDto,
} from './dto/create-influencer.dto';
import type { CancelPaymentDto, RecordPaymentDto, UpdatePaymentDto } from './dto/payout.dto';
import { REVIEW_TRANSITIONS } from './influencers.rules';
import { ACCOUNT_ORDER, InfluencersService, profileData } from './influencers.service';
import { PayoutsService } from './payouts.service';
import { ReferralsService } from './referrals.service';

/** Sign-ups returned for one influencer (and its CSV). */
export const MAX_SIGNUPS = 5000;

/** Everything staff can do with influencers. Every change is written to the audit log. */
@Injectable()
export class InfluencersAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
    private readonly influencers: InfluencersService,
    private readonly referrals: ReferralsService,
    private readonly payouts: PayoutsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async require(id: string) {
    const row = await this.prisma.influencer.findUnique({ where: { id }, include: { user: { select: { ...IDENTITY_SELECT, status: true } } } });
    if (!row) throw new NotFoundException('Influencer not found.');
    return { ...row, name: displayName(row.user) };
  }

  private audit(actor: AdminActor, action: string, summary: string, id: string) {
    return this.admin.recordAuditLog(actor, action, 'INFLUENCER', summary, id);
  }

  /** Newest first, with social accounts and referral totals. */
  async list(limit: number) {
    const [total, rows, stats] = await Promise.all([
      this.prisma.influencer.count(),
      this.prisma.influencer.findMany({
        take: limit,
        orderBy: { submittedAt: 'desc' },
        include: { user: { select: IDENTITY_SELECT }, socialAccounts: { orderBy: ACCOUNT_ORDER } },
      }),
      this.prisma.$queryRaw<Array<{ id: string; clicks: number; signups: number }>>`
        SELECT l.influencer_id AS id,
          SUM((SELECT COUNT(*) FROM referral_clicks c WHERE c.link_id = l.id))::int AS clicks,
          SUM((SELECT COUNT(*) FROM referral_attributions a WHERE a.link_id = l.id))::int AS signups
        FROM referral_links l GROUP BY l.influencer_id`,
    ]);
    const byId = new Map(stats.map((s) => [s.id, s]));
    const influencers = rows.map((row) => ({ ...withIdentity(row), clicks: byId.get(row.id)?.clicks ?? 0, signups: byId.get(row.id)?.signups ?? 0 }));
    return { total, count: influencers.length, influencers };
  }

  async detail(id: string) {
    const row = await this.prisma.influencer.findUnique({
      where: { id },
      include: { user: { select: IDENTITY_SELECT }, socialAccounts: { orderBy: ACCOUNT_ORDER } },
    });
    if (!row) throw new NotFoundException('Influencer not found.');
    const [referrals, payout, shared] = await Promise.all([
      this.referrals.overview(id),
      this.payouts.forStaff(id),
      row.socialAccounts.length
        ? this.prisma.influencerSocialAccount.findMany({
            where: { influencerId: { not: id }, OR: row.socialAccounts.map((a) => ({ platform: a.platform, handle: a.handle })) },
            select: { platform: true, handle: true, influencer: { select: { user: { select: { firstName: true, lastName: true } } } } },
          })
        : [],
    ]);
    const claimedBy = (a: { platform: string; handle: string }) => shared.filter((s) => s.platform === a.platform && s.handle === a.handle).map((s) => displayName(s.influencer.user));
    const profile = withIdentity(row);
    // Two people claiming the same profile is worth a closer look.
    return { ...profile, socialAccounts: profile.socialAccounts.map((a) => ({ ...a, alsoClaimedBy: claimedBy(a) })), referrals, payout, ...this.influencers.options() };
  }

  /** Adds an influencer with a login. Staff chose them, so they start approved. */
  async create(dto: AdminCreateInfluencerDto, actor: AdminActor) {
    const profile = await this.influencers.registrationData(dto.registration, 'admin');
    const { firstName, lastName, email, mobile, password } = dto.account;
    const user = await this.admin.createUser({ firstName, lastName, email, phone: mobile, password, role: Role.INFLUENCER }, actor, {
      ...profile,
      status: 'approved',
      reviewedAt: new Date(),
    });
    const row = await this.prisma.influencer.findUniqueOrThrow({ where: { userId: user.id }, select: { id: true } });
    await this.audit(actor, 'CREATE_INFLUENCER', `Added influencer ${displayName(user)}`, row.id);
    return { id: row.id };
  }

  async update(id: string, dto: AdminUpdateInfluencerDto, actor: AdminActor) {
    const row = await this.require(id);
    const data = profileData(dto);
    if (dto.adminNotes !== undefined) data.adminNotes = dto.adminNotes.trim() || null;
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update.');
    await this.prisma.influencer.update({ where: { id }, data });
    await this.audit(actor, 'UPDATE_INFLUENCER', `Edited influencer ${row.name}: ${Object.keys(data).join(', ')}`, id);
    return { success: true };
  }

  async review(id: string, dto: ReviewInfluencerDto, actor: AdminActor) {
    const row = await this.require(id);
    const { from, to, reasonRequired } = REVIEW_TRANSITIONS[dto.decision];
    const reason = dto.reason?.trim() || null;
    if (reasonRequired && !reason) throw new BadRequestException('Give a reason. The influencer will see it.');

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.influencer.updateMany({
        where: { id, status: { in: from } },
        data: { status: to, statusReason: to === 'approved' ? null : reason, reviewedAt: new Date() },
      });
      if (!count) throw new ConflictException(`This influencer is ${row.status ?? 'pending'} now. Refresh the page and try again.`);
      if (to === 'approved') {
        // Earlier versions held the login back while pending and suspended it on rejection. A suspension made for any
        // other reason stays.
        const lift = row.status === 'rejected' ? ['PENDING_APPROVAL' as const, 'SUSPENDED' as const] : ['PENDING_APPROVAL' as const];
        await tx.user.updateMany({ where: { id: row.userId, status: { in: lift } }, data: { status: 'ACTIVE' } });
      }
    });

    await this.audit(actor, `${dto.decision.toUpperCase()}_INFLUENCER`, `Influencer ${row.name}: ${to}${reason ? ` (${reason})` : ''}`, id);
    const message = {
      approved: 'Your influencer profile is approved. You can post in the feed and ask for referral links.',
      rejected: `Your influencer application was not approved. Reason: ${reason} You can edit your profile and apply again.`,
      suspended: `Your influencer profile is suspended. Reason: ${reason}`,
      pending: 'Your influencer profile is back and waiting for review.',
      removed: '',
    }[to];
    await this.notifications?.notifyUser({ userId: row.userId, category: 'APPROVAL', title: `Influencer profile ${to}`, message, href: '/dashboard/influencer' });
    return { success: true, status: to };
  }

  /** Hides the influencer and stops posting and links. Links, clicks and sign-ups are kept; "restore" brings them back. */
  async remove(id: string, actor: AdminActor) {
    const row = await this.require(id);
    await this.prisma.influencer.update({ where: { id }, data: { status: 'removed', statusReason: null } });
    await this.audit(actor, 'DELETE_INFLUENCER', `Removed influencer ${row.name}`, id);
    return { deleted: true };
  }

  // ---------- Social accounts ----------

  async addAccount(id: string, dto: SocialAccountDto, actor: AdminActor) {
    const row = await this.require(id);
    const account = await this.influencers.addAccount(id, dto, 'admin');
    await this.audit(actor, 'ADD_INFLUENCER_ACCOUNT', `${row.name}: added ${account.platform} ${account.handle}`, id);
    return account;
  }

  async updateAccount(id: string, accountId: string, dto: AdminUpdateSocialAccountDto, actor: AdminActor) {
    const row = await this.require(id);
    const account = await this.influencers.updateAccount(id, accountId, dto, 'admin');
    await this.audit(actor, 'UPDATE_INFLUENCER_ACCOUNT', `${row.name}: edited ${account.platform} ${account.handle}`, id);
    return account;
  }

  async removeAccount(id: string, accountId: string, actor: AdminActor) {
    const row = await this.require(id);
    const result = await this.influencers.removeAccount(id, accountId);
    await this.audit(actor, 'REMOVE_INFLUENCER_ACCOUNT', `${row.name}: removed a social account`, id);
    return result;
  }

  refreshAccount(id: string, accountId: string) {
    return this.influencers.refreshAccount(id, accountId);
  }

  // ---------- Referral access and links ----------

  async setReferralAccess(id: string, dto: AdminReferralAccessDto, actor: AdminActor) {
    const row = await this.require(id);
    const data: Prisma.InfluencerUpdateInput = {};
    if (dto.maxLinks !== undefined) data.maxReferralLinks = dto.maxLinks;
    if (dto.enabled !== undefined) {
      if (dto.enabled && row.status !== 'approved') throw new BadRequestException('Approve the influencer first.');
      data.referralStatus = dto.enabled ? 'enabled' : 'disabled';
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update.');
    await this.prisma.influencer.update({ where: { id }, data });
    const change = [dto.enabled === undefined ? '' : `access ${dto.enabled ? 'on' : 'off'}`, dto.maxLinks === undefined ? '' : `up to ${dto.maxLinks} links`].filter(Boolean).join(', ');
    await this.audit(actor, 'SET_REFERRAL_ACCESS', `${row.name}: ${change}`, id);
    if (dto.enabled !== undefined && data.referralStatus !== row.referralStatus) {
      await this.notifications?.notifyUser({
        userId: row.userId,
        category: 'APPROVAL',
        title: dto.enabled ? 'Referral links are ready' : 'Referral links switched off',
        message: dto.enabled ? 'You can now create referral links and share them with your audience.' : 'The organisers switched off your referral links. Contact them for details.',
        href: '/dashboard/influencer/referrals',
      });
    }
    return { success: true };
  }

  /** A link made by staff works at once: it also switches referral access on, unless staff switched it off before. */
  async createLink(id: string, dto: CreateReferralLinkDto, actor: AdminActor) {
    const row = await this.require(id);
    if (row.status !== 'approved') throw new BadRequestException('Approve the influencer first.');
    if (row.referralStatus === 'disabled') throw new BadRequestException('Referral access is switched off. Switch it on first.');
    const link = await this.referrals.createLink(id, dto);
    if (row.referralStatus !== 'enabled') await this.setReferralAccess(id, { enabled: true }, actor);
    await this.audit(actor, 'CREATE_REFERRAL_LINK', `${row.name}: new link ${link.code}`, id);
    if (!(await this.payouts.hasDetails(id))) {
      await this.notifications?.notifyUser({
        userId: row.userId,
        category: 'PAYMENT',
        title: 'Add your payment details',
        message: `The organisers made the link "${link.label}" for you. Add your UPI ID or bank account and PAN so they can pay you.`,
        href: '/dashboard/influencer/payments',
      });
    }
    return link;
  }

  async updateLink(linkId: string, dto: UpdateReferralLinkDto, actor: AdminActor) {
    const link = await this.referrals.updateLink(linkId, dto);
    await this.audit(actor, 'UPDATE_REFERRAL_LINK', `Link ${link.code}: ${link.label}, ${link.isActive ? 'on' : 'off'}`, link.influencerId);
    return link;
  }

  async deleteLink(linkId: string, actor: AdminActor) {
    const link = await this.referrals.deleteLink(linkId);
    await this.audit(actor, 'DELETE_REFERRAL_LINK', `Deleted unused link ${link.code}: ${link.label}`, link.influencerId);
    return { deleted: true };
  }

  // ---------- Payments (sent outside the site) ----------

  async recordPayment(id: string, dto: RecordPaymentDto, actor: AdminActor) {
    const row = await this.require(id);
    const payment = await this.payouts.record({ id, name: row.name, email: row.user.email }, dto, actor.email);
    const amount = `₹${payment.amount.toLocaleString('en-IN')}`;
    await this.audit(actor, 'RECORD_INFLUENCER_PAYMENT', `${row.name}: ${amount} by ${payment.method}, reference ${payment.reference}`, id);
    await this.notifications?.notifyUser({
      userId: row.userId,
      category: 'PAYMENT',
      title: `Payment of ${amount} sent`,
      message: `The organisers paid you ${amount} by ${payment.method === 'UPI' ? 'UPI' : 'bank transfer'}. Reference: ${payment.reference}.`,
      href: '/dashboard/influencer/payments',
    });
    return payment;
  }

  async updatePayment(id: string, paymentId: string, dto: UpdatePaymentDto, actor: AdminActor) {
    const row = await this.require(id);
    const { payment, changes } = await this.payouts.update(id, paymentId, dto);
    if (!changes.length) return payment;
    await this.audit(actor, 'UPDATE_INFLUENCER_PAYMENT', `${row.name}: ${changes.join(', ')}`, id);
    await this.notifications?.notifyUser({
      userId: row.userId,
      category: 'PAYMENT',
      title: 'Payment record corrected',
      message: `The organisers corrected a payment record. It now shows ₹${payment.amount.toLocaleString('en-IN')}, reference ${payment.reference}.`,
      href: '/dashboard/influencer/payments',
    });
    return payment;
  }

  async cancelPayment(id: string, paymentId: string, dto: CancelPaymentDto, actor: AdminActor) {
    const row = await this.require(id);
    const payment = await this.payouts.cancel(id, paymentId, dto.reason);
    const amount = `₹${payment.amount.toLocaleString('en-IN')}`;
    await this.audit(actor, 'CANCEL_INFLUENCER_PAYMENT', `${row.name}: ${amount}, reference ${payment.reference} (${payment.cancelReason})`, id);
    await this.notifications?.notifyUser({
      userId: row.userId,
      category: 'PAYMENT',
      title: `Payment record of ${amount} cancelled`,
      message: `The organisers cancelled the record with reference ${payment.reference}. Reason: ${payment.cancelReason}`,
      href: '/dashboard/influencer/payments',
    });
    return { success: true };
  }

  /** Who signed up through this influencer's links. Staff only. */
  async signups(id: string) {
    await this.require(id);
    const rows = await this.prisma.referralAttribution.findMany({
      where: { link: { influencerId: id } },
      orderBy: { createdAt: 'desc' },
      take: MAX_SIGNUPS,
      select: {
        createdAt: true,
        link: { select: { code: true, label: true } },
        user: { select: { id: true, ...IDENTITY_SELECT, role: true, runnerRegistrations: { where: { paymentStatus: 'CONFIRMED' }, select: { id: true } } } },
      },
    });
    return rows.map(({ createdAt, link, user }) => ({
      userId: user.id,
      name: displayName(user),
      email: user.email,
      role: user.role,
      code: link.code,
      label: link.label,
      paid: user.runnerRegistrations.length,
      createdAt,
    }));
  }
}
