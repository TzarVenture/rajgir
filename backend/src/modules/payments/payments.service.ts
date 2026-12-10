import { createHash, randomBytes } from 'crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_CONFIRMED, gstShareOfInclusive, isPaid } from '../../common/constants/payments';
import { IDENTITY_SELECT, displayName } from '../users/users.service';
import { PaymentGateway } from './payment.gateway';
import { VerifyPaymentDto } from './dto/payments.dto';

/** What the browser needs to open Razorpay Checkout. */
export interface RunnerOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  /** Public key id (never the secret). Returned here so the frontend needs no build-time key. */
  keyId: string;
  registrationNumber: string;
  prefill: { name: string; email: string; contact: string };
}

interface WebhookEnvelope {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; method?: string; error_description?: string } };
    order?: { entity?: { id?: string } };
  };
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private assertConfigured() {
    if (!this.gateway.isConfigured()) throw new ServiceUnavailableException('Payments are not available right now.');
  }

  /**
   * Creates (or reuses) the gateway order for the signed-in runner's own registration. The amount always
   * comes from the stored registration, never from the request.
   */
  async createRunnerOrder(userId: string, registrationNumber?: string): Promise<RunnerOrderResponse> {
    this.assertConfigured();

    const reg = registrationNumber
      ? await this.prisma.runnerRegistration.findFirst({
          where: { userId, registrationNumber },
          include: { user: { select: IDENTITY_SELECT } },
        })
      : (await this.prisma.runnerRegistration.findFirst({
          where: { userId, paymentStatus: { not: PAYMENT_CONFIRMED } },
          orderBy: { createdAt: 'desc' },
          include: { user: { select: IDENTITY_SELECT } },
        })) ??
        (await this.prisma.runnerRegistration.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          include: { user: { select: IDENTITY_SELECT } },
        }));
    if (!reg) throw new NotFoundException('You do not have a runner registration to pay for.');
    if (isPaid(reg.paymentStatus)) throw new ConflictException('This registration is already paid.');
    if (reg.netAmount < 1) throw new BadRequestException('Nothing to pay for this registration.');

    const amountPaise = reg.netAmount * 100;
    const prefill = { name: displayName(reg.user), email: reg.user.email, contact: reg.user.phone ?? '' };

    // Reuse an open order for the same amount so retries and page refreshes do not pile up orders.
    const open = await this.prisma.paymentOrder.findFirst({
      where: { registrationId: reg.id, status: 'CREATED', amountPaise },
      orderBy: { createdAt: 'desc' },
    });
    if (open) {
      return { orderId: open.providerOrderId, amountPaise, currency: open.currency, keyId: this.gateway.keyId(), registrationNumber: reg.registrationNumber, prefill };
    }

    // Razorpay receipts are limited to 40 characters.
    const receipt = `${reg.registrationNumber}-${randomBytes(4).toString('hex')}`.slice(0, 40);
    const order = await this.gateway.createOrder({ amountPaise, receipt, notes: { registrationNumber: reg.registrationNumber } });
    await this.prisma.paymentOrder.create({
      data: { registrationId: reg.id, providerOrderId: order.id, receipt: order.receipt, amountPaise, currency: order.currency },
    });
    return { orderId: order.id, amountPaise, currency: order.currency, keyId: this.gateway.keyId(), registrationNumber: reg.registrationNumber, prefill };
  }

  /** The browser reports a finished payment; the signature proves Razorpay issued it for this order. */
  async verifyRunnerPayment(userId: string, dto: VerifyPaymentDto): Promise<{ paymentStatus: string; registrationNumber: string }> {
    this.assertConfigured();

    const order = await this.prisma.paymentOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { registration: { select: { userId: true, registrationNumber: true } } },
    });
    // Same answer for "no such order" and "someone else's order": do not reveal which.
    if (!order || order.registration.userId !== userId) throw new NotFoundException('Payment order not found.');

    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('We could not verify this payment. If money was deducted it will be confirmed automatically.');
    }

    await this.markOrderPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    return { paymentStatus: PAYMENT_CONFIRMED, registrationNumber: order.registration.registrationNumber };
  }

  /**
   * The single place a registration becomes paid. Verify (browser) and the webhook both call it, in any
   * order and any number of times: only the first call changes anything.
   */
  async markOrderPaid(providerOrderId: string, providerPaymentId: string, method: string | null): Promise<{ changed: boolean }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const order = await tx.paymentOrder.findUnique({
        where: { providerOrderId },
        include: { registration: { include: { user: { select: IDENTITY_SELECT }, raceCategory: { select: { distance: true } } } } },
      });
      if (!order) throw new NotFoundException('Payment order not found.');

      const moved = await tx.paymentOrder.updateMany({
        where: { id: order.id, status: { not: 'PAID' } },
        data: { status: 'PAID', providerPaymentId, method, paidAt: new Date(), failureReason: null },
      });
      if (moved.count === 0) {
        if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
          this.logger.warn(`Second payment ${providerPaymentId} arrived for already-paid order ${providerOrderId}; refund it in the gateway.`);
        }
        return { changed: false };
      }

      const reg = order.registration;
      const confirmedAt = new Date();
      await tx.runnerRegistration.update({ where: { id: reg.id }, data: { paymentStatus: PAYMENT_CONFIRMED, paidAt: confirmedAt } });
      await tx.runnerLateAppeal.updateMany({
        where: {
          categoryId: reg.raceCategoryId,
          status: 'APPROVED',
          OR: [{ userId: reg.userId }, { email: reg.user.email.toLowerCase() }],
        },
        data: { status: 'USED', usedAt: confirmedAt },
      });
      await tx.paymentTransaction.create({
        data: {
          registrationNumber: reg.registrationNumber,
          payerName: displayName(reg.user),
          payerEmail: reg.user.email,
          distance: reg.raceCategory.distance,
          amount: reg.netAmount,
          gstAmount: gstShareOfInclusive(reg.netAmount),
          method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
          referenceCode: providerPaymentId.slice(0, 80),
          status: 'CAPTURED',
          notes: `Razorpay order ${providerOrderId}`,
        },
      });
      this.logger.log(`Payment confirmed: ${reg.registrationNumber} (${providerPaymentId})`);
      return {
        changed: true,
        userId: reg.userId,
        registrationNumber: reg.registrationNumber,
        distance: reg.raceCategory.distance,
        payerName: displayName(reg.user),
      };
    });

    if (outcome.changed && 'userId' in outcome) {
      await Promise.all([
        this.notifications.notifyUser({
          userId: outcome.userId,
          category: 'PAYMENT',
          title: `Payment confirmed (${outcome.distance})`,
          message: `Your payment for registration ${outcome.registrationNumber} has been confirmed.`,
          href: `/dashboard/runner?reg=${encodeURIComponent(outcome.registrationNumber)}`,
        }),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Payment received: ${outcome.registrationNumber}`,
          message: `${outcome.payerName} completed payment for ${outcome.distance}.`,
          href: '/admin/registrations',
        }),
      ]);
    }
    return { changed: outcome.changed };
  }

  /**
   * Webhook from the gateway. The caller has already received the raw body; the signature is checked here
   * against exactly those bytes. Redelivered events are harmless (unique event id + idempotent marking).
   */
  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventIdHeader: string | undefined): Promise<{ received: true }> {
    if (!rawBody || !this.gateway.verifyWebhookSignature(rawBody, signature)) {
      throw new BadRequestException('Invalid webhook signature.');
    }

    let envelope: WebhookEnvelope;
    try {
      envelope = JSON.parse(rawBody.toString('utf8')) as WebhookEnvelope;
    } catch {
      throw new BadRequestException('Invalid webhook body.');
    }
    const type = envelope.event ?? 'unknown';
    const eventId = (eventIdHeader || `body-${createHash('sha256').update(rawBody).digest('hex').slice(0, 40)}`).slice(0, 80);

    let eventRowId: string;
    try {
      const created = await this.prisma.paymentEvent.create({
        data: { providerEventId: eventId, type: type.slice(0, 64), payload: envelope as unknown as Prisma.InputJsonValue },
        select: { id: true },
      });
      eventRowId = created.id;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const existing = await this.prisma.paymentEvent.findUnique({ where: { providerEventId: eventId }, select: { id: true, processedAt: true } });
      if (!existing || existing.processedAt) return { received: true };
      eventRowId = existing.id; // seen before but never finished: process it now
    }

    const payment = envelope.payload?.payment?.entity;
    if (type === 'payment.captured' || type === 'order.paid') {
      const orderId = payment?.order_id ?? envelope.payload?.order?.entity?.id;
      const paymentId = payment?.id;
      if (orderId && paymentId) {
        try {
          await this.markOrderPaid(orderId, paymentId, payment?.method ?? null);
        } catch (error) {
          // An order we never created (same Razorpay account used elsewhere) is not an error for us.
          if (!(error instanceof NotFoundException)) throw error;
          this.logger.warn(`Webhook ${type} for unknown order ${orderId}; ignored.`);
        }
      }
    } else if (type === 'payment.failed') {
      const orderId = payment?.order_id;
      if (orderId) {
        await this.prisma.paymentOrder.updateMany({
          where: { providerOrderId: orderId, status: 'CREATED' },
          data: { failureReason: (payment?.error_description ?? 'Payment failed').slice(0, 300) },
        });
      }
    }

    await this.prisma.paymentEvent.update({ where: { id: eventRowId }, data: { processedAt: new Date() } });
    return { received: true };
  }
}
