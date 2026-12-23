import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, displayName } from '../users/users.service';
import { ADMIN_DEAL_HREF, SPONSOR_HREF, SPONSOR_LEDGER_LABEL, SPONSOR_ORDER_STATUS, SPONSOR_PAYMENT_STATUS, inr, logSponsorEvent } from '../sponsors/sponsors.rules';
import { PaymentGateway } from './payment.gateway';
import { VerifyPaymentDto } from './dto/payments.dto';

export interface SponsorOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  paymentId: string;
  reference: string;
  title: string;
  prefill: { name: string; email: string; contact: string };
}

/** PAID: the request is paid. REFUND_DUE: the money arrived but the request had been changed, cancelled or already paid. */
export interface SponsorVerifyResult {
  status: 'PAID' | 'REFUND_DUE';
  reference: string;
  message: string | null;
}

/**
 * Paying a sponsor payment request through Razorpay Checkout. The amount always comes from the stored request (only
 * staff set it). Verify and the webhook confirm a payment exactly once; a payment for a request that was changed,
 * cancelled or already paid is kept as REFUND_DUE and staff are told, instead of being lost.
 */
@Injectable()
export class SponsorPaymentsService {
  private readonly logger = new Logger(SponsorPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private assertConfigured() {
    if (!this.gateway.isConfigured()) throw new ServiceUnavailableException('Payments are not available right now.');
  }

  async createOrder(userId: string, paymentId: string): Promise<SponsorOrderResponse> {
    this.assertConfigured();
    const pay = await this.prisma.sponsorPayment.findUnique({
      where: { id: paymentId },
      include: { sponsor: { include: { user: { select: { ...IDENTITY_SELECT, status: true } } } } },
    });
    if (!pay || pay.sponsor.userId !== userId) throw new NotFoundException('Payment request not found.');
    if (pay.sponsor.user.status === 'SUSPENDED') throw new ForbiddenException('Your account is suspended. Please contact support.');
    if (pay.status === SPONSOR_PAYMENT_STATUS.PAID) throw new ConflictException('This request is already paid.');
    if (pay.status !== SPONSOR_PAYMENT_STATUS.REQUESTED) throw new BadRequestException('This payment request was cancelled by the organisers.');

    const amountPaise = pay.amountInr * 100;
    const u = pay.sponsor.user;
    const base = {
      amountPaise,
      keyId: this.gateway.keyId(),
      paymentId: pay.id,
      reference: pay.reference,
      title: pay.title,
      prefill: { name: displayName(u) || pay.sponsor.brandName, email: u.email ?? '', contact: u.phone ?? '' },
    };
    // Reuse an open order for the same amount so retries and refreshes do not pile up orders.
    const open = await this.prisma.sponsorPaymentOrder.findFirst({
      where: { paymentId: pay.id, status: SPONSOR_ORDER_STATUS.CREATED, amountPaise },
      orderBy: { createdAt: 'desc' },
    });
    if (open) return { ...base, orderId: open.providerOrderId, currency: open.currency };

    const receipt = `${pay.reference}-${randomBytes(4).toString('hex')}`.slice(0, 40);
    const order = await this.gateway.createOrder({ amountPaise, receipt, notes: { sponsorPayment: pay.reference } });
    await this.prisma.sponsorPaymentOrder.create({
      data: { paymentId: pay.id, providerOrderId: order.id, receipt: order.receipt, amountPaise, currency: order.currency },
    });
    return { ...base, orderId: order.id, currency: order.currency };
  }

  async verify(userId: string, dto: VerifyPaymentDto): Promise<SponsorVerifyResult> {
    this.assertConfigured();
    const order = await this.prisma.sponsorPaymentOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { payment: { select: { sponsor: { select: { userId: true } } } } },
    });
    // Same answer for "no such order" and "someone else's order".
    if (!order || order.payment.sponsor.userId !== userId) throw new NotFoundException('Payment order not found.');
    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Sponsor payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('We could not verify this payment. If money was deducted it will be confirmed automatically.');
    }
    await this.markPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    const final = await this.prisma.sponsorPaymentOrder.findUnique({ where: { providerOrderId: dto.razorpay_order_id }, include: { payment: true } });
    const paid = final?.status === SPONSOR_ORDER_STATUS.PAID;
    return {
      status: paid ? 'PAID' : 'REFUND_DUE',
      reference: final?.payment.reference ?? '',
      message: paid ? null : (final?.failureReason ?? 'This payment could not be used. It will be refunded.'),
    };
  }

  /**
   * The single place a sponsor payment is booked; verify and the webhook both call it, any number of times.
   * Throws NotFoundException only when the order is not a sponsor order (so the webhook can try other kinds).
   */
  async markPaid(providerOrderId: string, providerPaymentId: string, method: string | null): Promise<{ changed: boolean }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const order = await tx.sponsorPaymentOrder.findUnique({
        where: { providerOrderId },
        include: { payment: { include: { sponsor: { select: { id: true, userId: true, brandName: true, user: { select: IDENTITY_SELECT } } } } } },
      });
      if (!order) throw new NotFoundException('Sponsor payment order not found.');
      const now = new Date();
      // Claim the order first: a second call (webhook after verify, or a retry) stops here.
      const moved = await tx.sponsorPaymentOrder.updateMany({
        where: { id: order.id, status: SPONSOR_ORDER_STATUS.CREATED },
        data: { status: SPONSOR_ORDER_STATUS.PAID, providerPaymentId, method, paidAt: now, failureReason: null },
      });
      if (moved.count === 0) {
        if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
          this.logger.warn(`Second payment ${providerPaymentId} for sponsor order ${providerOrderId}; refund it in the gateway.`);
        }
        return { changed: false as const };
      }

      const pay = order.payment;
      let refundReason: string | null = null;
      if (order.amountPaise !== pay.amountInr * 100) {
        refundReason = `The organisers changed this request to ${inr(pay.amountInr)} before the payment completed. Please pay the new amount.`;
      } else {
        // The request is paid only if it is still open: the guarded write loses to a cancel or another payment.
        const { count } = await tx.sponsorPayment.updateMany({
          where: { id: pay.id, status: SPONSOR_PAYMENT_STATUS.REQUESTED, amountInr: Math.round(order.amountPaise / 100) },
          data: { status: SPONSOR_PAYMENT_STATUS.PAID, paidAt: now, providerPaymentId, method },
        });
        if (!count) {
          const current = await tx.sponsorPayment.findUnique({ where: { id: pay.id }, select: { status: true } });
          refundReason =
            current?.status === SPONSOR_PAYMENT_STATUS.PAID
              ? 'This request was already paid.'
              : current?.status === SPONSOR_PAYMENT_STATUS.CANCELLED
                ? 'The organisers cancelled this request before the payment completed.'
                : 'The organisers changed this request before the payment completed. Please pay the new amount.';
        }
      }

      const amountInr = Math.round(order.amountPaise / 100);
      await tx.paymentTransaction.create({
        data: {
          registrationNumber: pay.reference,
          payerName: pay.sponsor.brandName.slice(0, 120),
          payerEmail: (pay.sponsor.user.email ?? '').slice(0, 160),
          distance: SPONSOR_LEDGER_LABEL,
          amount: amountInr,
          gstAmount: 0,
          method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
          referenceCode: providerPaymentId.slice(0, 80),
          status: 'CAPTURED',
          notes: (refundReason
            ? `REFUND DUE — sponsor payment ${pay.reference} (${providerOrderId}): ${refundReason}`
            : `Sponsorship ${pay.reference} — ${pay.sponsor.brandName}: ${pay.title} (${providerOrderId})`
          ).slice(0, 300),
        },
      });

      if (refundReason) {
        await tx.sponsorPaymentOrder.update({ where: { id: order.id }, data: { status: SPONSOR_ORDER_STATUS.REFUND_DUE, failureReason: refundReason.slice(0, 300) } });
        await logSponsorEvent(tx, pay.sponsor.id, `A payment of ${inr(amountInr)} for ${pay.reference} could not be used and will be refunded: ${refundReason}`, 'PAYMENT', pay.id);
        return { changed: true as const, paid: false, pay, amountInr, refundReason };
      }
      await logSponsorEvent(tx, pay.sponsor.id, `Payment received: ${inr(amountInr)} for ${pay.title} (${pay.reference}).`, 'PAYMENT', pay.id);
      return { changed: true as const, paid: true, pay, amountInr, refundReason: null };
    });

    if (!outcome.changed || !this.notifications) return { changed: outcome.changed };
    const { pay, amountInr } = outcome;
    if (outcome.paid) {
      await Promise.all([
        this.notifications.notifyUser({
          userId: pay.sponsor.userId,
          category: 'PAYMENT',
          title: `Payment received: ${inr(amountInr)}`,
          message: `Thank you. ${pay.title} (${pay.reference}) is paid. Your receipt is on the Payments page.`,
          href: SPONSOR_HREF.payments,
        }),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `${pay.sponsor.brandName} paid ${inr(amountInr)}`,
          message: `${pay.title} (${pay.reference}) is paid.`,
          href: ADMIN_DEAL_HREF(pay.sponsor.id),
        }),
      ]);
    } else {
      await Promise.all([
        this.notifications.notifyUser({
          userId: pay.sponsor.userId,
          category: 'PAYMENT',
          title: 'Sponsor payment will be refunded',
          message: `We received ${inr(amountInr)} for ${pay.reference}, but it could not be used: ${outcome.refundReason} It will be refunded in full.`,
          href: SPONSOR_HREF.payments,
        }),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Refund needed: sponsor payment ${pay.reference}`,
          message: `${pay.sponsor.brandName} paid ${inr(amountInr)}. ${outcome.refundReason} Refund it in Razorpay.`,
          href: '/admin/sponsor-payments',
        }),
      ]);
    }
    return { changed: true };
  }

  /** A failed attempt is recorded on the order; the request stays payable. */
  async markFailed(providerOrderId: string, reason: string) {
    await this.prisma.sponsorPaymentOrder.updateMany({ where: { providerOrderId, status: SPONSOR_ORDER_STATUS.CREATED }, data: { failureReason: reason.slice(0, 300) } });
  }
}
