import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { InfluencerPayment, InfluencerPayoutDetails, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { displayName } from '../users/users.service';
import type { RecordPaymentDto, SavePayoutDetailsDto, UpdatePaymentDto } from './dto/payout.dto';
import { maskTail, mergePayoutDetails, paidOnDate } from './payouts.rules';

export interface Payee {
  id: string;
  name: string;
  email: string;
}

const PAYMENT_ORDER = [{ paidOn: 'desc' as const }, { createdAt: 'desc' as const }];

function fullDetails(row: InfluencerPayoutDetails) {
  const { accountHolder, upiId, accountNumber, ifsc, bankName, pan, updatedAt } = row;
  return { accountHolder, upiId, accountNumber, ifsc, bankName, pan, updatedAt };
}

/** What the influencer gets back: the account number and PAN are never sent in full again. */
function maskedDetails(row: InfluencerPayoutDetails) {
  return { ...fullDetails(row), accountNumber: maskTail(row.accountNumber), pan: maskTail(row.pan) };
}

function paymentView(row: InfluencerPayment) {
  const { id, amount, method, reference, note, cancelledAt, cancelReason, createdAt } = row;
  return { id, amount, paidOn: row.paidOn.toISOString().slice(0, 10), method, reference, note, cancelledAt, cancelReason, createdAt };
}

const totalOf = (rows: InfluencerPayment[]) => rows.reduce((sum, r) => sum + (r.cancelledAt ? 0 : r.amount), 0);

/** Bank details of influencers, and the payments staff made to them outside the site. No money moves here. */
@Injectable()
export class PayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------- Influencer ----------

  private async mine(userId: string) {
    const row = await this.prisma.influencer.findUnique({
      where: { userId },
      select: { id: true, status: true, user: { select: { firstName: true, lastName: true } } },
    });
    if (!row) throw new NotFoundException('You have no influencer profile yet.');
    return row;
  }

  async myDetails(userId: string) {
    const { id } = await this.mine(userId);
    const row = await this.prisma.influencerPayoutDetails.findUnique({ where: { influencerId: id } });
    return { details: row ? maskedDetails(row) : null };
  }

  async saveMyDetails(userId: string, dto: SavePayoutDetailsDto) {
    const me = await this.mine(userId);
    if (me.status === 'removed') throw new ForbiddenException('Your influencer profile is not active. Contact the organisers for help.');
    const saved = await this.prisma.influencerPayoutDetails.findUnique({ where: { influencerId: me.id } });
    const result = mergePayoutDetails(dto, saved);
    if (result.ok === false) throw new BadRequestException(result.error);
    const { details } = result;
    if (saved && (Object.keys(details) as Array<keyof typeof details>).every((key) => details[key] === saved[key])) return { details: maskedDetails(saved) };

    const row = await this.prisma.influencerPayoutDetails.upsert({ where: { influencerId: me.id }, update: details, create: { ...details, influencerId: me.id } });
    const name = displayName(me.user);
    await this.notifications?.notifyAdmins({
      category: 'PAYMENT',
      title: saved ? 'Influencer changed payment details' : 'Influencer added payment details',
      message: saved ? `${name} changed their payment details. Confirm the change with them before you pay.` : `${name} added their payment details.`,
      href: `/admin/influencers/${me.id}`,
    });
    return { details: maskedDetails(row) };
  }

  async deleteMyDetails(userId: string) {
    const me = await this.mine(userId);
    const { count } = await this.prisma.influencerPayoutDetails.deleteMany({ where: { influencerId: me.id } });
    if (!count) throw new NotFoundException('You have no saved payment details.');
    await this.notifications?.notifyAdmins({
      category: 'PAYMENT',
      title: 'Influencer deleted payment details',
      message: `${displayName(me.user)} deleted their payment details. Ask them for new details before you pay.`,
      href: `/admin/influencers/${me.id}`,
    });
    return { deleted: true };
  }

  async myPayments(userId: string) {
    const { id } = await this.mine(userId);
    const rows = await this.prisma.influencerPayment.findMany({ where: { influencerId: id }, orderBy: PAYMENT_ORDER });
    return { total: totalOf(rows), payments: rows.map(paymentView) };
  }

  // ---------- Staff ----------

  async hasDetails(influencerId: string) {
    return (await this.prisma.influencerPayoutDetails.count({ where: { influencerId } })) > 0;
  }

  /** Full details: super admins only. */
  async forStaff(influencerId: string) {
    const [details, rows] = await Promise.all([
      this.prisma.influencerPayoutDetails.findUnique({ where: { influencerId } }),
      this.prisma.influencerPayment.findMany({ where: { influencerId }, orderBy: PAYMENT_ORDER }),
    ]);
    return {
      details: details ? fullDetails(details) : null,
      total: totalOf(rows),
      payments: rows.map((r) => ({ ...paymentView(r), recordedBy: r.recordedBy })),
    };
  }

  private paidOn(day: string) {
    const date = paidOnDate(day);
    if (!date) throw new BadRequestException('Enter a valid payment date that is not in the future.');
    return date;
  }

  private reference(raw: string) {
    const reference = raw.trim();
    if (!reference) throw new BadRequestException('Enter the transaction reference.');
    return reference;
  }

  /** Locks the influencer, so pressing the button twice cannot record one transfer twice. */
  private async requireNewReference(tx: Prisma.TransactionClient, influencerId: string, reference: string, exceptId?: string) {
    await tx.$queryRaw`SELECT id FROM influencers WHERE id = ${influencerId}::uuid FOR UPDATE`;
    const same = await tx.influencerPayment.count({
      where: { influencerId, cancelledAt: null, reference: { equals: reference, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (same) throw new ConflictException('A payment with this reference is already recorded.');
  }

  async record(payee: Payee, dto: RecordPaymentDto, recordedBy: string) {
    const paidOn = this.paidOn(dto.paidOn);
    const reference = this.reference(dto.reference);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.requireNewReference(tx, payee.id, reference);
      return tx.influencerPayment.create({
        data: {
          influencerId: payee.id,
          payeeName: payee.name.slice(0, 160),
          payeeEmail: payee.email.slice(0, 255),
          amount: dto.amount,
          paidOn,
          method: dto.method,
          reference,
          note: dto.note?.trim() || null,
          recordedBy: recordedBy.slice(0, 255),
        },
      });
    });
    return paymentView(row);
  }

  /** Corrects a recorded payment. Returns what changed, for the audit log. */
  async update(influencerId: string, paymentId: string, dto: UpdatePaymentDto) {
    const data: Prisma.InfluencerPaymentUpdateManyMutationInput = {};
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.method !== undefined) data.method = dto.method;
    if (dto.paidOn !== undefined) data.paidOn = this.paidOn(dto.paidOn);
    if (dto.reference !== undefined) data.reference = this.reference(dto.reference);
    if (dto.note !== undefined) data.note = dto.note.trim() || null;
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.influencerPayment.findFirst({ where: { id: paymentId, influencerId } });
      if (!before) throw new NotFoundException('Payment not found.');
      await this.requireNewReference(tx, influencerId, (data.reference as string | undefined) ?? before.reference, paymentId);
      const { count } = await tx.influencerPayment.updateMany({ where: { id: paymentId, cancelledAt: null }, data });
      if (!count) throw new ConflictException('A cancelled payment cannot be edited.');
      const [from, to] = [paymentView(before), paymentView(await tx.influencerPayment.findUniqueOrThrow({ where: { id: paymentId } }))];
      const changes = (['amount', 'paidOn', 'method', 'reference', 'note'] as const).filter((k) => from[k] !== to[k]).map((k) => `${k} ${from[k] ?? 'none'} -> ${to[k] ?? 'none'}`);
      return { payment: to, changes };
    });
  }

  /** Kept in the history, but no longer counted. */
  async cancel(influencerId: string, paymentId: string, reason: string) {
    const cancelReason = reason.trim();
    if (!cancelReason) throw new BadRequestException('Give a reason. The influencer will see it.');
    const row = await this.prisma.influencerPayment.findFirst({ where: { id: paymentId, influencerId } });
    if (!row) throw new NotFoundException('Payment not found.');
    const { count } = await this.prisma.influencerPayment.updateMany({ where: { id: paymentId, cancelledAt: null }, data: { cancelledAt: new Date(), cancelReason } });
    if (!count) throw new ConflictException('This payment is already cancelled.');
    return { ...paymentView(row), cancelReason };
  }
}
