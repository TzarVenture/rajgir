import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { displayName } from '../users/users.service';
import type { CreateReferralLinkDto, ReferralClickDto, UpdateReferralLinkDto } from './dto/create-influencer.dto';
import { generateReferralCode, isBotUserAgent, normalizeReferralCode } from './influencers.rules';
import { findWorkingLink } from './referral-credit';

export interface ReferralTotals {
  clicks: number;
  visitors: number;
  signups: number;
  /** Confirmed race registrations of the people who signed up. */
  paid: number;
}

const ZERO: ReferralTotals = { clicks: 0, visitors: 0, signups: 0, paid: 0 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DAILY_DAYS = 30;

@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------- Visitors ----------

  /** Records one opened link and says where to send the visitor. 404 when the link does not work (any more). */
  async click(dto: ReferralClickDto) {
    if (!UUID.test(dto.visitorId)) throw new BadRequestException('Invalid visitor id.');
    const link = await findWorkingLink(this.prisma, dto.code);
    if (!link) throw new NotFoundException('This link is not active.');
    const counted = !isBotUserAgent(dto.userAgent);
    if (counted) await this.prisma.referralClick.create({ data: { linkId: link.id, visitorId: dto.visitorId } });
    return { destination: link.destination, counted };
  }

  // ---------- Influencer ----------

  private async mine(userId: string) {
    const row = await this.prisma.influencer.findUnique({ where: { userId }, include: { user: { select: { firstName: true, lastName: true } } } });
    if (!row) throw new NotFoundException('You have no influencer profile yet.');
    return row;
  }

  async request(userId: string, note?: string) {
    const { count } = await this.prisma.influencer.updateMany({
      where: { userId, status: 'approved', referralStatus: { in: ['none', 'disabled'] } },
      data: { referralStatus: 'requested', referralNote: note?.trim() || null, referralRequestedAt: new Date() },
    });
    if (!count) throw new ConflictException('You have already asked for referral access, or your profile is not approved yet.');
    const me = await this.mine(userId);
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: 'Referral access requested',
      message: `${displayName(me.user)} asked for referral links.${me.referralNote ? ` Note: ${me.referralNote}` : ''}`,
      href: '/admin/influencers',
    });
    return this.overviewFor(userId);
  }

  async overviewFor(userId: string) {
    const me = await this.mine(userId);
    return { access: me.referralStatus, maxLinks: me.maxReferralLinks, ...(await this.overview(me.id)) };
  }

  /** Counts only: an influencer never sees who signed up. */
  async overview(influencerId: string) {
    const [links, stats, visitors, daily] = await Promise.all([
      this.prisma.referralLink.findMany({ where: { influencerId }, orderBy: { createdAt: 'desc' } }),
      this.linkTotals(influencerId),
      this.prisma.$queryRaw<Array<{ n: number }>>`
        SELECT COUNT(DISTINCT c.visitor_id)::int AS n FROM referral_clicks c JOIN referral_links l ON l.id = c.link_id WHERE l.influencer_id = ${influencerId}::uuid`,
      this.daily(influencerId),
    ]);
    const rows = links.map((link) => ({ ...link, ...(stats.get(link.id) ?? ZERO) }));
    const sum = (key: keyof ReferralTotals) => rows.reduce((n, r) => n + r[key], 0);
    // One person may open two links, so visitors are counted across links instead of added up.
    return { links: rows, totals: { clicks: sum('clicks'), visitors: visitors[0]?.n ?? 0, signups: sum('signups'), paid: sum('paid') }, daily };
  }

  private async linkTotals(influencerId: string): Promise<Map<string, ReferralTotals>> {
    const rows = await this.prisma.$queryRaw<Array<ReferralTotals & { id: string }>>`
      SELECT l.id,
        (SELECT COUNT(*)::int FROM referral_clicks c WHERE c.link_id = l.id) AS clicks,
        (SELECT COUNT(DISTINCT c.visitor_id)::int FROM referral_clicks c WHERE c.link_id = l.id) AS visitors,
        (SELECT COUNT(*)::int FROM referral_attributions a WHERE a.link_id = l.id) AS signups,
        (SELECT COUNT(*)::int FROM referral_attributions a JOIN runner_registrations r ON r.user_id = a.user_id AND r.payment_status = 'CONFIRMED' WHERE a.link_id = l.id) AS paid
      FROM referral_links l WHERE l.influencer_id = ${influencerId}::uuid`;
    return new Map(rows.map(({ id, ...totals }) => [id, totals]));
  }

  /** Clicks and sign-ups per day (Indian time), every day of the period included. */
  private daily(influencerId: string) {
    return this.prisma.$queryRaw<Array<{ date: string; clicks: number; signups: number }>>`
      WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date - ${DAILY_DAYS - 1}::int, (now() AT TIME ZONE 'Asia/Kolkata')::date, interval '1 day')::date AS day
      ),
      clicks AS (
        SELECT (c.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day, COUNT(*)::int AS n
        FROM referral_clicks c JOIN referral_links l ON l.id = c.link_id
        WHERE l.influencer_id = ${influencerId}::uuid AND c.created_at > now() - ${DAILY_DAYS + 1}::int * interval '1 day' GROUP BY 1
      ),
      signups AS (
        SELECT (a.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day, COUNT(*)::int AS n
        FROM referral_attributions a JOIN referral_links l ON l.id = a.link_id
        WHERE l.influencer_id = ${influencerId}::uuid AND a.created_at > now() - ${DAILY_DAYS + 1}::int * interval '1 day' GROUP BY 1
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS date, COALESCE(c.n, 0) AS clicks, COALESCE(s.n, 0) AS signups
      FROM days d LEFT JOIN clicks c ON c.day = d.day LEFT JOIN signups s ON s.day = d.day ORDER BY d.day`;
  }

  async createMine(userId: string, dto: CreateReferralLinkDto) {
    const me = await this.mine(userId);
    this.requireAccess(me);
    return this.createLink(me.id, dto);
  }

  async updateMine(userId: string, linkId: string, dto: UpdateReferralLinkDto) {
    await this.requireMine(userId, linkId);
    return this.updateLink(linkId, dto);
  }

  async deleteMine(userId: string, linkId: string) {
    await this.requireMine(userId, linkId);
    await this.deleteLink(linkId);
    return { deleted: true };
  }

  private async requireMine(userId: string, linkId: string) {
    const me = await this.mine(userId);
    this.requireAccess(me);
    const link = await this.prisma.referralLink.findFirst({ where: { id: linkId, influencerId: me.id }, select: { id: true } });
    if (!link) throw new NotFoundException('Referral link not found.');
  }

  private requireAccess(row: { status: string | null; referralStatus: string }) {
    if (row.status !== 'approved' || row.referralStatus !== 'enabled') throw new ForbiddenException('Referral links open once the organisers enable them for you.');
  }

  // ---------- Links (shared by the influencer and staff) ----------

  async createLink(influencerId: string, dto: CreateReferralLinkDto) {
    const label = dto.label.trim();
    if (!label) throw new BadRequestException('Give the link a name, for example Instagram bio.');
    const wanted = dto.code?.trim() ? normalizeReferralCode(dto.code) : null;
    if (dto.code?.trim() && !wanted) throw new BadRequestException('A code has 4 to 24 letters, digits or dashes, for example RAVI10.');

    const owner = await this.prisma.influencer.findUnique({ where: { id: influencerId }, select: { stageName: true, user: { select: { firstName: true } } } });
    if (!owner) throw new NotFoundException('Influencer not found.');

    for (let attempt = 0; ; attempt++) {
      const code = wanted ?? generateReferralCode(owner.stageName || owner.user.firstName);
      try {
        return await this.prisma.$transaction(async (tx) => {
          await this.requireRoom(tx, influencerId);
          return tx.referralLink.create({ data: { influencerId, code, label, destination: dto.destination ?? '/' } });
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
        if (wanted) throw new ConflictException('This code is already taken. Choose another one.');
        if (attempt >= 4) throw new ConflictException('Could not make a code. Please try again.');
      }
    }
  }

  async updateLink(linkId: string, dto: UpdateReferralLinkDto) {
    const link = await this.prisma.referralLink.findUnique({ where: { id: linkId } });
    if (!link) throw new NotFoundException('Referral link not found.');
    const data: Prisma.ReferralLinkUpdateInput = {};
    if (dto.label !== undefined) {
      if (!dto.label.trim()) throw new BadRequestException('Give the link a name.');
      data.label = dto.label.trim();
    }
    if (dto.destination !== undefined) data.destination = dto.destination;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    return this.prisma.$transaction(async (tx) => {
      if (dto.isActive) await this.requireRoom(tx, link.influencerId, linkId);
      return tx.referralLink.update({ where: { id: linkId }, data });
    });
  }

  /** Only a link nobody has used: results are what payments are based on, so a used link is switched off instead. */
  async deleteLink(linkId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Locked, so a click or sign-up cannot arrive between the check and the delete.
      await tx.$queryRaw`SELECT id FROM referral_links WHERE id = ${linkId}::uuid FOR UPDATE`;
      const link = await tx.referralLink.findUnique({ where: { id: linkId }, include: { _count: { select: { clicks: true, attributions: true } } } });
      if (!link) throw new NotFoundException('Referral link not found.');
      if (link._count.clicks || link._count.attributions) throw new ConflictException('This link already has results, so it cannot be deleted. Switch it off instead.');
      await tx.referralLink.delete({ where: { id: linkId } });
      return link;
    });
  }

  /** Locks the influencer, then checks the limit, so two quick requests cannot both pass it. */
  private async requireRoom(tx: Prisma.TransactionClient, influencerId: string, exceptLinkId?: string) {
    const [row] = await tx.$queryRaw<Array<{ max: number }>>`SELECT max_referral_links AS max FROM influencers WHERE id = ${influencerId}::uuid FOR UPDATE`;
    const active = await tx.referralLink.count({ where: { influencerId, isActive: true, ...(exceptLinkId ? { id: { not: exceptLinkId } } : {}) } });
    if (active >= (row?.max ?? 0)) throw new BadRequestException(`Up to ${row?.max ?? 0} links can be on at the same time. Switch one off first.`);
  }
}
