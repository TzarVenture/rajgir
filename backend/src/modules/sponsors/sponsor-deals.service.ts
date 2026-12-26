import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationCategory, NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, displayName, identityOf } from '../users/users.service';
import {
  CancelSponsorPaymentDto,
  CreateSponsorDeliverableDto,
  ReleaseSponsorPaymentDto,
  SendSponsorTermsDto,
  SponsorItemKind,
  SponsorMessageDto,
  SponsorUpdateDeliverableDto,
  StaffSponsorMessageDto,
  UpdateSponsorDeliverableDto,
  UpdateSponsorPaymentDto,
} from './dto/sponsors.dto';
import {
  ADMIN_DEAL_HREF,
  PAYMENT_REMINDER_DAYS,
  SPONSOR_HREF,
  SPONSOR_ORDER_STATUS,
  SPONSOR_PAYMENT_STATUS,
  TERMS_STATUS,
  dayKey,
  inclusionItems,
  inr,
  logSponsorEvent,
} from './sponsors.rules';

export interface SponsorStaffActor {
  id: string;
  email: string;
  role: Role | string;
}

type Tx = Prisma.TransactionClient;
type SponsorRow = Prisma.SponsorProfileGetPayload<{ include: { user: { select: typeof IDENTITY_SELECT & { status: true; id: true } } } }>;

const STALE = (what: string) => `This ${what} was changed by someone else after you opened it. Reload to see the latest version.`;

/** A date-only input ("2027-01-31") as the Date Prisma stores in a DATE column; "" clears it. */
function parseDay(value: string | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === '') return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || dayKey(d) !== value) throw new BadRequestException('Use a real calendar date (YYYY-MM-DD).');
  return d;
}

/**
 * The sponsor "deal": one page per sponsor holding the conversation, the versioned terms, the payments the organisers
 * release and the deliverables checklist. Used by both portals; every change notifies the other side and is kept as
 * a SYSTEM line in the message history, so nothing that was agreed is lost or overwritten.
 */
@Injectable()
export class SponsorDealsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly chatGateway?: ChatGateway,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------------------------

  private notifySponsor(userId: string, title: string, message: string, href: string, category: NotificationCategory = 'APPROVAL') {
    this.chatGateway?.notifyUser(userId, 'sponsor:update', { href });
    return this.notifications?.notifyUser({ userId, category, title, message, href }).then(() => undefined);
  }

  private async notifyStaff(title: string, message: string, href: string, category: NotificationCategory = 'APPROVAL') {
    try {
      const admins = await this.prisma.user.findMany({ where: { role: Role.SUPER_ADMIN, status: { not: 'SUSPENDED' } }, select: { id: true } });
      for (const a of admins) this.chatGateway?.notifyUser(a.id, 'sponsor:update', { href });
    } catch {
      // Live signal is best-effort; never block the primary action.
    }
    return this.notifications?.notifyAdmins({ category, title, message, href }).then(() => undefined);
  }

  private async audit(actor: SponsorStaffActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: String(actor.role), action, targetType: 'SPONSOR', targetId, summary: summary.slice(0, 400) },
    });
  }

  private static assertVersion(current: Date, version: string | undefined, what: string) {
    if (version && current.toISOString() !== version) throw new ConflictException(STALE(what));
  }

  /** Serialises changes to one sponsor's deal (terms versions, acceptance) across requests and API instances. */
  private static async lockSponsor(tx: Tx, sponsorId: string) {
    await tx.$queryRaw`SELECT id FROM sponsor_profiles WHERE id = ${sponsorId}::uuid FOR UPDATE`;
  }

  /** The signed-in sponsor's profile. Suspended accounts and rejected applications cannot use the deal. */
  private async sponsorOf(userId: string): Promise<SponsorRow> {
    const p = await this.prisma.sponsorProfile.findUnique({
      where: { userId },
      include: { user: { select: { ...IDENTITY_SELECT, status: true, id: true } } },
    });
    if (!p) throw new ForbiddenException('Only Sponsor accounts can open the sponsorship deal.');
    if (p.user.status === 'SUSPENDED') throw new ForbiddenException('Your account is suspended. Please contact support.');
    if (p.status === 'rejected') throw new ForbiddenException('Your sponsor application was not approved.');
    return p;
  }

  private async sponsorById(sponsorId: string): Promise<SponsorRow> {
    const p = await this.prisma.sponsorProfile.findUnique({
      where: { id: sponsorId },
      include: { user: { select: { ...IDENTITY_SELECT, status: true, id: true } } },
    });
    if (!p) throw new NotFoundException('Sponsor not found.');
    return p;
  }

  private async staffName(actor: SponsorStaffActor) {
    const u = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { firstName: true, lastName: true } });
    const name = u ? displayName(u) : '';
    return `${name || 'Organiser'} (Rajgir Marathon)`.slice(0, 120);
  }

  /** Totals shown at the top of both deal pages. */
  private static summary(
    terms: { status: string; amountInr: number }[],
    payments: { status: string; amountInr: number; dueDate: Date | null }[],
    now = new Date(),
  ) {
    const accepted = terms.find((t) => t.status === TERMS_STATUS.ACCEPTED) ?? null;
    const paid = payments.filter((p) => p.status === SPONSOR_PAYMENT_STATUS.PAID);
    const open = payments.filter((p) => p.status === SPONSOR_PAYMENT_STATUS.REQUESTED);
    const today = dayKey(now);
    return {
      agreedInr: accepted?.amountInr ?? null,
      paidInr: paid.reduce((s, p) => s + p.amountInr, 0),
      requestedInr: open.reduce((s, p) => s + p.amountInr, 0),
      overdueCount: open.filter((p) => p.dueDate && dayKey(p.dueDate) < today).length,
      openRequests: open.length,
    };
  }

  /** The stage of the deal, from the application status and the newest terms version. */
  private static stage(profileStatus: string, latestTerms: { status: string } | undefined, hasAccepted: boolean) {
    if (profileStatus === 'rejected') return 'REJECTED';
    if (profileStatus !== 'approved' && profileStatus !== 'discussion') return 'APPLICATION_PENDING';
    if (!latestTerms) return 'NEGOTIATING';
    if (latestTerms.status === TERMS_STATUS.SENT) return hasAccepted ? 'REVISION_SENT' : 'TERMS_SENT';
    if (latestTerms.status === TERMS_STATUS.CHANGES_REQUESTED) return 'CHANGES_REQUESTED';
    if (hasAccepted) return 'AGREED';
    return 'NEGOTIATING';
  }

  private static paymentView(p: Prisma.SponsorPaymentGetPayload<{ include: { orders: true } }>, now = new Date()) {
    const refundDue = p.orders.filter((o) => o.status === SPONSOR_ORDER_STATUS.REFUND_DUE);
    return {
      id: p.id,
      reference: p.reference,
      title: p.title,
      note: p.note,
      amountInr: p.amountInr,
      dueDate: p.dueDate ? dayKey(p.dueDate) : null,
      overdue: p.status === SPONSOR_PAYMENT_STATUS.REQUESTED && !!p.dueDate && dayKey(p.dueDate) < dayKey(now),
      status: p.status,
      paidAt: p.paidAt?.toISOString() ?? null,
      providerPaymentId: p.providerPaymentId,
      method: p.method,
      cancelledReason: p.cancelledReason,
      cancelledAt: p.cancelledAt?.toISOString() ?? null,
      refundDue: refundDue.map((o) => ({ orderId: o.providerOrderId, paymentId: o.providerPaymentId, amountInr: Math.round(o.amountPaise / 100), reason: o.failureReason })),
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private async loadDeal(sponsorId: string, includeInternal: boolean) {
    const [terms, messages, payments, deliverables] = await Promise.all([
      this.prisma.sponsorTerms.findMany({ where: { sponsorId }, orderBy: { version: 'desc' } }),
      this.prisma.sponsorMessage.findMany({
        where: { sponsorId, ...(includeInternal ? {} : { internal: false }) },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      this.prisma.sponsorPayment.findMany({ where: { sponsorId }, include: { orders: true }, orderBy: { createdAt: 'desc' } }),
      this.prisma.sponsorDeliverable.findMany({ where: { sponsorId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const now = new Date();
    const accepted = terms.find((t) => t.status === TERMS_STATUS.ACCEPTED);
    return {
      terms: terms.map((t) => ({ ...t, sentAt: t.sentAt.toISOString(), respondedAt: t.respondedAt?.toISOString() ?? null, updatedAt: t.updatedAt.toISOString() })),
      messages: messages.reverse().map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
      payments: payments.map((p) => SponsorDealsService.paymentView(p, now)),
      deliverables: deliverables.map((d) => ({
        ...d,
        dueDate: d.dueDate ? dayKey(d.dueDate) : null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      })),
      summary: SponsorDealsService.summary(terms, payments, now),
      acceptedVersion: accepted?.version ?? null,
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Sponsor side
  // ---------------------------------------------------------------------------------------------

  /** The sponsor's deal page. Opening it marks the organisers' messages as read. */
  async sponsorDeal(userId: string) {
    const p = await this.sponsorOf(userId);
    const deal = await this.loadDeal(p.id, false);
    const lastRead = p.sponsorLastReadAt;
    const unread = deal.messages.filter((m) => m.authorType !== 'SPONSOR' && (!lastRead || m.createdAt > lastRead.toISOString())).length;
    await this.prisma.sponsorProfile.update({ where: { id: p.id }, data: { sponsorLastReadAt: new Date() } });
    return {
      sponsor: { id: p.id, brandName: p.brandName, tierInterest: p.tierInterest, budgetBand: p.budgetBand, status: p.status, decisionNote: p.decisionNote },
      stage: SponsorDealsService.stage(p.status, deal.terms[0], deal.acceptedVersion !== null),
      unread,
      ...deal,
    };
  }

  /** The sponsor's checklist alone (does not mark messages as read). */
  async sponsorChecklist(userId: string) {
    const p = await this.sponsorOf(userId);
    const rows = await this.prisma.sponsorDeliverable.findMany({ where: { sponsorId: p.id }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((d) => ({ ...d, dueDate: d.dueDate ? dayKey(d.dueDate) : null, createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString() }));
  }

  async sponsorPostMessage(userId: string, dto: SponsorMessageDto) {
    const p = await this.sponsorOf(userId);
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Write a message first.');
    const msg = await this.prisma.sponsorMessage.create({
      data: {
        sponsorId: p.id,
        authorId: userId,
        authorName: `${displayName(p.user) || p.brandName} (${p.brandName})`.slice(0, 120),
        authorType: 'SPONSOR',
        body,
        topic: dto.topic ?? 'GENERAL',
        refId: dto.refId ?? null,
      },
    });
    await this.prisma.sponsorProfile.update({ where: { id: p.id }, data: { sponsorLastReadAt: new Date() } });
    await this.notifyStaff(`Message from ${p.brandName}`, body.length > 140 ? `${body.slice(0, 137)}...` : body, ADMIN_DEAL_HREF(p.id), 'SYSTEM');
    return { ...msg, createdAt: msg.createdAt.toISOString() };
  }

  /** The sponsor accepts one terms version. Only the newest version still on offer can be accepted. */
  async acceptTerms(userId: string, termsId: string, note?: string) {
    const p = await this.sponsorOf(userId);
    const { terms, created } = await this.prisma.$transaction(async (tx) => {
      await SponsorDealsService.lockSponsor(tx, p.id);
      const t = await tx.sponsorTerms.findFirst({ where: { id: termsId, sponsorId: p.id } });
      if (!t) throw new NotFoundException('These terms were not found.');
      if (t.status !== TERMS_STATUS.SENT) throw new ConflictException('These terms are no longer open. Reload to see the latest version.');
      const newer = await tx.sponsorTerms.count({ where: { sponsorId: p.id, version: { gt: t.version } } });
      if (newer) throw new ConflictException('The organisers sent a newer version. Reload to see it.');
      const now = new Date();
      const { count } = await tx.sponsorTerms.updateMany({
        where: { id: t.id, status: TERMS_STATUS.SENT },
        data: { status: TERMS_STATUS.ACCEPTED, respondedAt: now, respondedById: userId, responseNote: note?.trim() || null },
      });
      if (!count) throw new ConflictException('These terms are no longer open. Reload to see the latest version.');
      await tx.sponsorTerms.updateMany({
        where: { sponsorId: p.id, status: TERMS_STATUS.ACCEPTED, id: { not: t.id } },
        data: { status: TERMS_STATUS.SUPERSEDED },
      });
      // Each line of the accepted inclusions becomes a checklist item, unless it is already on the list.
      const existing = await tx.sponsorDeliverable.findMany({ where: { sponsorId: p.id }, select: { title: true, sortOrder: true } });
      const have = new Set(existing.map((d) => d.title.trim().toLowerCase()));
      let order = existing.reduce((m, d) => Math.max(m, d.sortOrder), 0);
      const fresh = inclusionItems(t.inclusions).filter((title) => !have.has(title.toLowerCase()));
      if (fresh.length) {
        await tx.sponsorDeliverable.createMany({
          data: fresh.map((title) => ({ sponsorId: p.id, title, owner: 'ORGANISER', termsVersion: t.version, sortOrder: ++order })),
        });
      }
      // Option A — Full payment (100%): automatically create a payable REQUESTED payment for this accepted terms version.
      const paymentTitle = `${t.tier} (Terms v${t.version})`.slice(0, 160);
      const existingPayment = await tx.sponsorPayment.findFirst({
        where: { sponsorId: p.id, title: paymentTitle, status: { in: [SPONSOR_PAYMENT_STATUS.REQUESTED, SPONSOR_PAYMENT_STATUS.PAID] } },
        select: { id: true },
      });
      if (!existingPayment && t.amountInr > 0) {
        await tx.sponsorPayment.create({
          data: {
            sponsorId: p.id,
            reference: SponsorDealsService.newReference(),
            title: paymentTitle,
            note: t.paymentTerms?.slice(0, 500) || null,
            amountInr: t.amountInr,
            status: SPONSOR_PAYMENT_STATUS.REQUESTED,
          },
        });
      }
      await logSponsorEvent(
        tx,
        p.id,
        `${p.brandName} accepted terms v${t.version}: ${t.tier}, ${inr(t.amountInr)}. Full payment request created.${note?.trim() ? ` Note: ${note.trim()}` : ''}`,
        'TERMS',
        t.id,
      );
      return { terms: t, created: fresh.length };
    });
    await this.notifySponsor(
      p.userId,
      `Payment ready for ${terms.tier} (Terms v${terms.version})`,
      `Your full payment of ${inr(terms.amountInr)} is ready to pay online in Sponsorship Payments.`,
      SPONSOR_HREF.payments,
      'PAYMENT',
    );
    await this.notifyStaff(
      `${p.brandName} accepted the sponsorship terms`,
      `Version ${terms.version} (${terms.tier}, ${inr(terms.amountInr)}) accepted.${created ? ` ${created} checklist item(s) added.` : ''} Full payment request was created automatically.`,
      ADMIN_DEAL_HREF(p.id),
    );
    return { success: true, version: terms.version, deliverablesAdded: created };
  }

  async requestTermsChanges(userId: string, termsId: string, note: string) {
    const p = await this.sponsorOf(userId);
    const t = await this.prisma.$transaction(async (tx) => {
      await SponsorDealsService.lockSponsor(tx, p.id);
      const row = await tx.sponsorTerms.findFirst({ where: { id: termsId, sponsorId: p.id } });
      if (!row) throw new NotFoundException('These terms were not found.');
      const { count } = await tx.sponsorTerms.updateMany({
        where: { id: row.id, status: TERMS_STATUS.SENT },
        data: { status: TERMS_STATUS.CHANGES_REQUESTED, respondedAt: new Date(), respondedById: userId, responseNote: note.trim() },
      });
      if (!count) throw new ConflictException('These terms are no longer open. Reload to see the latest version.');
      await tx.sponsorMessage.create({
        data: {
          sponsorId: p.id,
          authorId: userId,
          authorName: `${displayName(p.user) || p.brandName} (${p.brandName})`.slice(0, 120),
          authorType: 'SPONSOR',
          body: `Asked for changes to terms v${row.version}: ${note.trim()}`.slice(0, 2000),
          topic: 'TERMS',
          refId: row.id,
        },
      });
      return row;
    });
    await this.notifyStaff(`${p.brandName} asked for changes to the terms`, `Version ${t.version}: ${note.trim().slice(0, 160)}`, ADMIN_DEAL_HREF(p.id));
    return { success: true };
  }

  /** A sponsor updates a checklist item they are responsible for (status and a proof link). */
  async sponsorUpdateDeliverable(userId: string, id: string, dto: SponsorUpdateDeliverableDto) {
    const p = await this.sponsorOf(userId);
    const d = await this.prisma.sponsorDeliverable.findFirst({ where: { id, sponsorId: p.id } });
    if (!d) throw new NotFoundException('Checklist item not found.');
    if (d.owner !== 'SPONSOR') throw new ForbiddenException('Only the organisers update this item. Send them a message if something is wrong.');
    SponsorDealsService.assertVersion(d.updatedAt, dto.version, 'item');
    const data: Prisma.SponsorDeliverableUpdateManyMutationInput = {
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.proofUrl !== undefined ? { proofUrl: dto.proofUrl.trim() || null } : {}),
      updatedById: userId,
    };
    const { count } = await this.prisma.sponsorDeliverable.updateMany({ where: { id, updatedAt: d.updatedAt }, data });
    if (!count) throw new ConflictException(STALE('item'));
    const updated = await this.prisma.sponsorDeliverable.findUniqueOrThrow({ where: { id } });
    if (dto.status && dto.status !== d.status) {
      await logSponsorEvent(this.prisma, p.id, `${p.brandName} marked "${d.title}" as ${dto.status.replace('_', ' ').toLowerCase()}.`, 'DELIVERABLE', d.id);
      await this.notifyStaff(`${p.brandName} updated a checklist item`, `"${d.title}" is now ${dto.status.replace('_', ' ').toLowerCase()}.`, ADMIN_DEAL_HREF(p.id));
    }
    return { ...updated, dueDate: updated.dueDate ? dayKey(updated.dueDate) : null, updatedAt: updated.updatedAt.toISOString() };
  }

  /**
   * A sponsor appeals a decision on an offer or giveaway. A rejected item goes back to the organisers as PENDING
   * (it shows in Appeals again); for any other status the request is recorded and the organisers are told.
   */
  async appealItem(userId: string, kind: SponsorItemKind, id: string, reason: string) {
    const p = await this.sponsorOf(userId);
    const text = reason.trim();
    const item =
      kind === 'offer'
        ? await this.prisma.sponsorOffer.findFirst({ where: { id, sponsorId: p.id } })
        : await this.prisma.sponsorGiveaway.findFirst({ where: { id, sponsorId: p.id } });
    if (!item) throw new NotFoundException(`Sponsor ${kind} not found.`);

    let reopened = false;
    if (item.status === 'REJECTED') {
      const where = { id, sponsorId: p.id, status: 'REJECTED' };
      const data = { status: 'PENDING', reviewedAt: null, reviewedById: null };
      const { count } =
        kind === 'offer' ? await this.prisma.sponsorOffer.updateMany({ where, data }) : await this.prisma.sponsorGiveaway.updateMany({ where, data });
      if (!count) throw new ConflictException('This item was just reviewed again. Reload to see its status.');
      reopened = true;
    }
    const label = item.status === 'APPROVED' ? 'change request' : reopened ? 'appeal' : 'question';
    await this.prisma.sponsorMessage.create({
      data: {
        sponsorId: p.id,
        authorId: userId,
        authorName: `${displayName(p.user) || p.brandName} (${p.brandName})`.slice(0, 120),
        authorType: 'SPONSOR',
        body: `${label === 'appeal' ? 'Appeal' : label === 'change request' ? 'Change request' : 'Question'} on ${kind} "${item.title}": ${text}`.slice(0, 2000),
        topic: kind === 'offer' ? 'OFFER' : 'GIVEAWAY',
        refId: item.id,
      },
    });
    await this.notifyStaff(
      `${p.brandName}: ${label} on ${kind} "${item.title}"`,
      reopened ? `The sponsor asks you to reconsider: ${text.slice(0, 140)}` : text.slice(0, 160),
      ADMIN_DEAL_HREF(p.id),
    );
    return { success: true, reopened, status: reopened ? 'PENDING' : item.status };
  }

  // ---------------------------------------------------------------------------------------------
  // Staff side
  // ---------------------------------------------------------------------------------------------

  /** Every sponsor with the state of their deal, for the admin "Sponsor deals" list. */
  async adminListDeals() {
    const sponsors = await this.prisma.sponsorProfile.findMany({
      orderBy: { submittedAt: 'desc' },
      take: 500,
      include: {
        user: { select: IDENTITY_SELECT },
        terms: { orderBy: { version: 'desc' }, select: { status: true, amountInr: true, version: true, tier: true } },
        payments: { select: { status: true, amountInr: true, dueDate: true } },
        _count: { select: { deliverables: true } },
      },
    });
    const ids = sponsors.map((s) => s.id);
    const [lastMessages, messageCounts] = ids.length
      ? await Promise.all([
          this.prisma.sponsorMessage.findMany({
            where: { sponsorId: { in: ids } },
            orderBy: { createdAt: 'desc' },
            distinct: ['sponsorId'],
            select: { sponsorId: true, body: true, authorType: true, authorName: true, createdAt: true },
          }),
          this.prisma.sponsorMessage.groupBy({
            by: ['sponsorId'],
            where: { sponsorId: { in: ids } },
            _count: { _all: true },
          }),
        ])
      : [[], []];
    const lastBySponsor = new Map(lastMessages.map((m) => [m.sponsorId, m]));
    const countBySponsor = new Map(messageCounts.map((m) => [m.sponsorId, m._count._all]));
    const unreadRows = await Promise.all(
      sponsors.map((s) =>
        this.prisma.sponsorMessage.count({ where: { sponsorId: s.id, authorType: 'SPONSOR', ...(s.staffLastReadAt ? { createdAt: { gt: s.staffLastReadAt } } : {}) } }),
      ),
    );
    return sponsors.map((s, i) => {
      const accepted = s.terms.find((t) => t.status === TERMS_STATUS.ACCEPTED);
      const last = lastBySponsor.get(s.id);
      return {
        id: s.id,
        brandName: s.brandName,
        industry: s.industry,
        tierInterest: s.tierInterest,
        status: s.status,
        contact: identityOf(s.user),
        stage: SponsorDealsService.stage(s.status, s.terms[0], !!accepted),
        latestTerms: s.terms[0] ?? null,
        agreedTier: accepted?.tier ?? null,
        ...SponsorDealsService.summary(s.terms, s.payments),
        deliverables: s._count.deliverables,
        unread: unreadRows[i],
        messageCount: countBySponsor.get(s.id) ?? 0,
        lastMessageAt: last?.createdAt.toISOString() ?? null,
        lastMessageBody: last ? (last.body.length > 140 ? `${last.body.slice(0, 137)}...` : last.body) : null,
        lastMessageAuthorType: last?.authorType ?? null,
      };
    });
  }

  /** One sponsor's full deal for staff, including staff-only notes. Opening it marks the sponsor's messages as read. */
  async adminDeal(sponsorId: string) {
    const p = await this.sponsorById(sponsorId);
    const [deal, offers, giveaways] = await Promise.all([
      this.loadDeal(p.id, true),
      this.prisma.sponsorOffer.findMany({ where: { sponsorId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.sponsorGiveaway.findMany({ where: { sponsorId }, orderBy: { createdAt: 'desc' } }),
    ]);
    const lastRead = p.staffLastReadAt;
    const unread = deal.messages.filter((m) => m.authorType === 'SPONSOR' && (!lastRead || m.createdAt > lastRead.toISOString())).length;
    await this.prisma.sponsorProfile.update({ where: { id: p.id }, data: { staffLastReadAt: new Date() } });
    return {
      sponsor: {
        id: p.id,
        userId: p.userId,
        brandName: p.brandName,
        industry: p.industry,
        tierInterest: p.tierInterest,
        budgetBand: p.budgetBand,
        brandWebsite: p.brandWebsite,
        proposalDeliverables: p.proposalDeliverables,
        status: p.status,
        decisionNote: p.decisionNote,
        submittedAt: p.submittedAt.toISOString(),
        accountStatus: p.user.status,
        contact: identityOf(p.user),
      },
      stage: SponsorDealsService.stage(p.status, deal.terms[0], deal.acceptedVersion !== null),
      unread,
      offers: offers.map((o) => ({ ...o, updatedAt: o.updatedAt.toISOString() })),
      giveaways: giveaways.map((g) => ({ ...g, updatedAt: g.updatedAt.toISOString() })),
      ...deal,
    };
  }

  async staffPostMessage(sponsorId: string, dto: StaffSponsorMessageDto, actor: SponsorStaffActor) {
    const p = await this.sponsorById(sponsorId);
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Write a message first.');
    const internal = !!dto.internal;
    const msg = await this.prisma.sponsorMessage.create({
      data: {
        sponsorId: p.id,
        authorId: actor.id,
        authorName: await this.staffName(actor),
        authorType: 'STAFF',
        internal,
        body,
        topic: dto.topic ?? 'GENERAL',
        refId: dto.refId ?? null,
      },
    });
    await this.prisma.sponsorProfile.update({ where: { id: p.id }, data: { staffLastReadAt: new Date() } });
    if (!internal) {
      await this.notifySponsor(p.userId, 'New message from the organisers', body.length > 140 ? `${body.slice(0, 137)}...` : body, SPONSOR_HREF.deal, 'SYSTEM');
    }
    return { ...msg, createdAt: msg.createdAt.toISOString() };
  }

  /** Sends a new terms version. Any version still waiting for an answer is replaced by it (SUPERSEDED). */
  async sendTerms(sponsorId: string, dto: SendSponsorTermsDto, actor: SponsorStaffActor) {
    const p = await this.sponsorById(sponsorId);
    if (p.status !== 'approved' && p.status !== 'discussion') {
      throw new BadRequestException('Approve the sponsor (or mark the application "in discussion") before sending terms.');
    }
    const t = await this.prisma.$transaction(async (tx) => {
      await SponsorDealsService.lockSponsor(tx, p.id);
      const last = await tx.sponsorTerms.findFirst({ where: { sponsorId: p.id }, orderBy: { version: 'desc' }, select: { version: true } });
      await tx.sponsorTerms.updateMany({
        where: { sponsorId: p.id, status: { in: [TERMS_STATUS.SENT, TERMS_STATUS.CHANGES_REQUESTED] } },
        data: { status: TERMS_STATUS.SUPERSEDED },
      });
      const created = await tx.sponsorTerms.create({
        data: {
          sponsorId: p.id,
          version: (last?.version ?? 0) + 1,
          tier: dto.tier.trim(),
          amountInr: dto.amountInr,
          inclusions: dto.inclusions.trim(),
          paymentTerms: dto.paymentTerms?.trim() || null,
          sentById: actor.id,
        },
      });
      await logSponsorEvent(tx, p.id, `Terms v${created.version} sent: ${created.tier}, ${inr(created.amountInr)}.`, 'TERMS', created.id);
      return created;
    });
    await this.audit(actor, 'SEND_SPONSOR_TERMS', `Sent terms v${t.version} to ${p.brandName}: ${t.tier}, ${inr(t.amountInr)}`, t.id);
    await this.notifySponsor(
      p.userId,
      t.version === 1 ? 'Sponsorship terms ready for you' : `Updated sponsorship terms (version ${t.version})`,
      `${t.tier}, ${inr(t.amountInr)}. Review them and accept, or ask for changes.`,
      SPONSOR_HREF.deal,
    );
    return { ...t, sentAt: t.sentAt.toISOString(), updatedAt: t.updatedAt.toISOString() };
  }

  async withdrawTerms(termsId: string, actor: SponsorStaffActor) {
    const t = await this.prisma.sponsorTerms.findUnique({ where: { id: termsId }, include: { sponsor: { select: { userId: true, brandName: true } } } });
    if (!t) throw new NotFoundException('Terms not found.');
    const { count } = await this.prisma.sponsorTerms.updateMany({ where: { id: termsId, status: TERMS_STATUS.SENT }, data: { status: TERMS_STATUS.WITHDRAWN } });
    if (!count) throw new ConflictException('Only terms still waiting for the sponsor can be withdrawn. Reload to see the latest status.');
    await logSponsorEvent(this.prisma, t.sponsorId, `Terms v${t.version} were withdrawn by the organisers.`, 'TERMS', t.id);
    await this.audit(actor, 'WITHDRAW_SPONSOR_TERMS', `Withdrew terms v${t.version} of ${t.sponsor.brandName}`, t.id);
    await this.notifySponsor(t.sponsor.userId, 'Sponsorship terms withdrawn', `Version ${t.version} was withdrawn. The organisers will send updated terms.`, SPONSOR_HREF.deal);
    return { success: true };
  }

  // Payments --------------------------------------------------------------------------------------

  /** All payment requests of all sponsors, newest first (admin "Sponsor payments" page). */
  async adminListPayments() {
    const rows = await this.prisma.sponsorPayment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: { orders: true, sponsor: { select: { id: true, brandName: true, user: { select: IDENTITY_SELECT } } } },
    });
    const now = new Date();
    return rows.map((r) => ({
      ...SponsorDealsService.paymentView(r, now),
      sponsor: { id: r.sponsor.id, brandName: r.sponsor.brandName, contact: identityOf(r.sponsor.user) },
    }));
  }

  private static newReference() {
    return `SP-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  /** Staff release an amount for the sponsor to pay. Only approved sponsors can be asked to pay. */
  async releasePayment(sponsorId: string, dto: ReleaseSponsorPaymentDto, actor: SponsorStaffActor) {
    const p = await this.sponsorById(sponsorId);
    if (p.status !== 'approved') throw new BadRequestException('Approve the sponsor before asking them to pay.');
    const dueDate = parseDay(dto.dueDate) ?? null;
    let created: Prisma.SponsorPaymentGetPayload<{ include: { orders: true } }> | null = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      try {
        created = await this.prisma.sponsorPayment.create({
          data: {
            sponsorId: p.id,
            reference: SponsorDealsService.newReference(),
            title: dto.title.trim(),
            note: dto.note?.trim() || null,
            amountInr: dto.amountInr,
            dueDate,
            releasedById: actor.id,
          },
          include: { orders: true },
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      }
    }
    if (!created) throw new ConflictException('Could not create the payment request. Please try again.');
    await logSponsorEvent(
      this.prisma,
      p.id,
      `Payment requested: ${created.title}, ${inr(created.amountInr)}${dueDate ? `, due ${dayKey(dueDate)}` : ''} (${created.reference}).`,
      'PAYMENT',
      created.id,
    );
    await this.audit(actor, 'RELEASE_SPONSOR_PAYMENT', `Requested ${inr(created.amountInr)} from ${p.brandName}: ${created.title} (${created.reference})`, created.id);
    await this.notifySponsor(
      p.userId,
      `Payment of ${inr(created.amountInr)} requested`,
      `${created.title}${dueDate ? `, due by ${dayKey(dueDate)}` : ''}. Pay it from your Payments page.`,
      SPONSOR_HREF.payments,
      'PAYMENT',
    );
    return SponsorDealsService.paymentView(created);
  }

  /** Edit a request that is not paid yet. The write is guarded by status and version, so a payment never races it. */
  async updatePayment(id: string, dto: UpdateSponsorPaymentDto, actor: SponsorStaffActor) {
    const pay = await this.prisma.sponsorPayment.findUnique({ where: { id }, include: { sponsor: { select: { userId: true, brandName: true } } } });
    if (!pay) throw new NotFoundException('Payment request not found.');
    if (pay.status !== SPONSOR_PAYMENT_STATUS.REQUESTED) throw new BadRequestException(pay.status === 'PAID' ? 'A paid request cannot be changed.' : 'A cancelled request cannot be changed.');
    SponsorDealsService.assertVersion(pay.updatedAt, dto.version, 'payment request');
    const dueDate = parseDay(dto.dueDate);
    const data: Prisma.SponsorPaymentUpdateManyMutationInput = {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.amountInr !== undefined ? { amountInr: dto.amountInr } : {}),
      ...(dueDate !== undefined ? { dueDate, reminderSentAt: null } : {}),
      ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
    };
    const { count } = await this.prisma.sponsorPayment.updateMany({ where: { id, status: SPONSOR_PAYMENT_STATUS.REQUESTED, updatedAt: pay.updatedAt }, data });
    if (!count) throw new ConflictException('This request was just paid or changed. Reload to see its status.');
    const updated = await this.prisma.sponsorPayment.findUniqueOrThrow({ where: { id }, include: { orders: true } });
    const amountChanged = dto.amountInr !== undefined && dto.amountInr !== pay.amountInr;
    await logSponsorEvent(
      this.prisma,
      pay.sponsorId,
      `Payment request ${pay.reference} updated: ${updated.title}, ${inr(updated.amountInr)}${updated.dueDate ? `, due ${dayKey(updated.dueDate)}` : ''}.`,
      'PAYMENT',
      id,
    );
    await this.audit(actor, 'UPDATE_SPONSOR_PAYMENT', `Updated ${pay.reference} of ${pay.sponsor.brandName}${amountChanged ? `: ${inr(pay.amountInr)} → ${inr(updated.amountInr)}` : ''}`, id);
    await this.notifySponsor(
      pay.sponsor.userId,
      amountChanged ? `Payment amount changed to ${inr(updated.amountInr)}` : 'Payment request updated',
      `${updated.title} (${pay.reference})${updated.dueDate ? `, due by ${dayKey(updated.dueDate)}` : ''}.`,
      SPONSOR_HREF.payments,
      'PAYMENT',
    );
    return SponsorDealsService.paymentView(updated);
  }

  async cancelPayment(id: string, dto: CancelSponsorPaymentDto, actor: SponsorStaffActor) {
    const pay = await this.prisma.sponsorPayment.findUnique({ where: { id }, include: { sponsor: { select: { userId: true, brandName: true } } } });
    if (!pay) throw new NotFoundException('Payment request not found.');
    if (pay.status === SPONSOR_PAYMENT_STATUS.PAID) throw new BadRequestException('A paid request cannot be cancelled.');
    if (pay.status === SPONSOR_PAYMENT_STATUS.CANCELLED) return SponsorDealsService.paymentView(await this.prisma.sponsorPayment.findUniqueOrThrow({ where: { id }, include: { orders: true } }));
    SponsorDealsService.assertVersion(pay.updatedAt, dto.version, 'payment request');
    const reason = dto.reason.trim();
    const { count } = await this.prisma.sponsorPayment.updateMany({
      where: { id, status: SPONSOR_PAYMENT_STATUS.REQUESTED },
      data: { status: SPONSOR_PAYMENT_STATUS.CANCELLED, cancelledReason: reason, cancelledAt: new Date() },
    });
    if (!count) throw new ConflictException('This request was just paid. Reload to see its status.');
    await logSponsorEvent(this.prisma, pay.sponsorId, `Payment request ${pay.reference} (${inr(pay.amountInr)}) was cancelled: ${reason}`, 'PAYMENT', id);
    await this.audit(actor, 'CANCEL_SPONSOR_PAYMENT', `Cancelled ${pay.reference} (${inr(pay.amountInr)}) of ${pay.sponsor.brandName}: ${reason}`, id);
    await this.notifySponsor(pay.sponsor.userId, 'Payment request cancelled', `${pay.title} (${pay.reference}) no longer needs to be paid. Reason: ${reason}`, SPONSOR_HREF.payments, 'PAYMENT');
    return SponsorDealsService.paymentView(await this.prisma.sponsorPayment.findUniqueOrThrow({ where: { id }, include: { orders: true } }));
  }

  /** The signed-in sponsor's payment requests (also part of the deal page). */
  async sponsorPayments(userId: string) {
    const p = await this.sponsorOf(userId);
    const rows = await this.prisma.sponsorPayment.findMany({ where: { sponsorId: p.id }, include: { orders: true }, orderBy: { createdAt: 'desc' } });
    const now = new Date();
    return {
      sponsor: { brandName: p.brandName, status: p.status },
      payments: rows.map((r) => SponsorDealsService.paymentView(r, now)),
      summary: SponsorDealsService.summary(await this.prisma.sponsorTerms.findMany({ where: { sponsorId: p.id }, select: { status: true, amountInr: true } }), rows, now),
    };
  }

  /** One reminder per open request, a few days before its due date (claimed first so it is sent once). */
  async runPaymentReminders(now = new Date()) {
    const limit = new Date(`${dayKey(new Date(now.getTime() + PAYMENT_REMINDER_DAYS * 86_400_000))}T00:00:00.000Z`);
    const due = await this.prisma.sponsorPayment.findMany({
      where: { status: SPONSOR_PAYMENT_STATUS.REQUESTED, reminderSentAt: null, dueDate: { not: null, lte: limit } },
      include: { sponsor: { select: { userId: true, brandName: true, id: true } } },
      take: 200,
    });
    let sent = 0;
    for (const pay of due) {
      const { count } = await this.prisma.sponsorPayment.updateMany({ where: { id: pay.id, reminderSentAt: null, status: SPONSOR_PAYMENT_STATUS.REQUESTED }, data: { reminderSentAt: now } });
      if (!count || !pay.dueDate) continue;
      const overdue = dayKey(pay.dueDate) < dayKey(now);
      await this.notifySponsor(
        pay.sponsor.userId,
        overdue ? `Payment overdue: ${inr(pay.amountInr)}` : `Payment due soon: ${inr(pay.amountInr)}`,
        `${pay.title} (${pay.reference}) ${overdue ? 'was' : 'is'} due on ${dayKey(pay.dueDate)}.`,
        SPONSOR_HREF.payments,
        'PAYMENT',
      );
      if (overdue) {
        await this.notifyStaff(`Sponsor payment overdue: ${pay.sponsor.brandName}`, `${pay.reference} (${inr(pay.amountInr)}) was due on ${dayKey(pay.dueDate)}.`, '/admin/sponsor-payments', 'PAYMENT');
      }
      sent++;
    }
    return { reminded: sent };
  }

  // Deliverables ----------------------------------------------------------------------------------

  async createDeliverable(sponsorId: string, dto: CreateSponsorDeliverableDto, actor: SponsorStaffActor) {
    const p = await this.sponsorById(sponsorId);
    const last = await this.prisma.sponsorDeliverable.findFirst({ where: { sponsorId }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
    const d = await this.prisma.sponsorDeliverable.create({
      data: {
        sponsorId,
        title: dto.title.trim(),
        details: dto.details?.trim() || null,
        owner: dto.owner ?? 'ORGANISER',
        dueDate: parseDay(dto.dueDate) ?? null,
        status: dto.status ?? 'TODO',
        proofUrl: dto.proofUrl?.trim() || null,
        sortOrder: (last?.sortOrder ?? 0) + 1,
        updatedById: actor.id,
      },
    });
    await logSponsorEvent(this.prisma, sponsorId, `Checklist item added: "${d.title}" (${d.owner === 'SPONSOR' ? 'to be delivered by you' : 'delivered by the organisers'}).`, 'DELIVERABLE', d.id);
    await this.audit(actor, 'CREATE_SPONSOR_DELIVERABLE', `Added "${d.title}" to ${p.brandName}'s checklist`, d.id);
    await this.notifySponsor(
      p.userId,
      d.owner === 'SPONSOR' ? 'New item for you to deliver' : 'Checklist item added',
      `"${d.title}"${d.dueDate ? `, due ${dayKey(d.dueDate)}` : ''}.`,
      SPONSOR_HREF.checklist,
    );
    return { ...d, dueDate: d.dueDate ? dayKey(d.dueDate) : null, updatedAt: d.updatedAt.toISOString() };
  }

  async updateDeliverable(id: string, dto: UpdateSponsorDeliverableDto, actor: SponsorStaffActor) {
    const d = await this.prisma.sponsorDeliverable.findUnique({ where: { id }, include: { sponsor: { select: { userId: true, brandName: true } } } });
    if (!d) throw new NotFoundException('Checklist item not found.');
    SponsorDealsService.assertVersion(d.updatedAt, dto.version, 'item');
    const dueDate = parseDay(dto.dueDate);
    const data: Prisma.SponsorDeliverableUpdateManyMutationInput = {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.details !== undefined ? { details: dto.details.trim() || null } : {}),
      ...(dto.owner !== undefined ? { owner: dto.owner } : {}),
      ...(dueDate !== undefined ? { dueDate } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.proofUrl !== undefined ? { proofUrl: dto.proofUrl.trim() || null } : {}),
      updatedById: actor.id,
    };
    const { count } = await this.prisma.sponsorDeliverable.updateMany({ where: { id, updatedAt: d.updatedAt }, data });
    if (!count) throw new ConflictException(STALE('item'));
    const updated = await this.prisma.sponsorDeliverable.findUniqueOrThrow({ where: { id } });
    await this.audit(actor, 'UPDATE_SPONSOR_DELIVERABLE', `Updated "${updated.title}" of ${d.sponsor.brandName} (${updated.status})`, id);
    if (dto.status && dto.status !== d.status) {
      await logSponsorEvent(this.prisma, d.sponsorId, `"${updated.title}" is now ${updated.status.replace('_', ' ').toLowerCase()}.`, 'DELIVERABLE', id);
      await this.notifySponsor(
        d.sponsor.userId,
        updated.status === 'DONE' ? `Delivered: ${updated.title}` : 'Checklist item updated',
        `"${updated.title}" is now ${updated.status.replace('_', ' ').toLowerCase()}.${updated.proofUrl ? ' Proof is attached.' : ''}`,
        SPONSOR_HREF.checklist,
      );
    }
    return { ...updated, dueDate: updated.dueDate ? dayKey(updated.dueDate) : null, updatedAt: updated.updatedAt.toISOString() };
  }

  async deleteDeliverable(id: string, actor: SponsorStaffActor) {
    const d = await this.prisma.sponsorDeliverable.findUnique({ where: { id }, include: { sponsor: { select: { userId: true, brandName: true } } } });
    if (!d) throw new NotFoundException('Checklist item not found.');
    await this.prisma.sponsorDeliverable.delete({ where: { id } });
    await logSponsorEvent(this.prisma, d.sponsorId, `Checklist item removed: "${d.title}".`, 'DELIVERABLE', id);
    await this.audit(actor, 'DELETE_SPONSOR_DELIVERABLE', `Removed "${d.title}" from ${d.sponsor.brandName}'s checklist`, id);
    await this.notifySponsor(d.sponsor.userId, 'Checklist item removed', `"${d.title}" was removed from your checklist.`, SPONSOR_HREF.checklist);
    return { success: true };
  }
}
