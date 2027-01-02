import { createHash, randomBytes } from 'crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { ChatGateway } from '../chat/chat.gateway';
import { BibsService } from '../bibs/bibs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_CONFIRMED, gstShareOfInclusive, isPaid } from '../../common/constants/payments';
import { IDENTITY_SELECT, displayName } from '../users/users.service';
import { PaymentGateway } from './payment.gateway';
import { assertCategoryOpen } from '../runners/race-capacity';
import { withRegistrationNumber } from '../runners/registration-number';
import { VerifyPaymentDto } from './dto/payments.dto';
import {
  EXPO_STALL_LEDGER_LABEL,
  STALL_HOLD_KIND,
  STALL_HOLD_MINUTES,
  STALL_INTEREST_STATUS,
  STALL_ORDER_STATUS,
  categoryAllowed,
  isFoodVendor,
} from '../../common/constants/vendors';
import { stallMirror } from '../registrations/vendor-stalls.util';
import { TourismPaymentsService } from './tourism-payments.service';
import { SponsorPaymentsService } from './sponsor-payments.service';
import { GroupPaymentsService } from './group-payments.service';

/** What the browser needs to open Razorpay Checkout. */
export interface RunnerOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  /** Public key id (never the secret). Returned here so the frontend needs no build-time key. */
  keyId: string;
  checkoutId: string;
  distance: string;
  prefill: { name: string; email: string; contact: string };
}

export interface VendorStallOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  stallId: string;
  stallNumber: string;
  /** Until when the stall is held for this vendor's checkout. */
  holdExpiresAt: string;
  prefill: { name: string; email: string; contact: string };
}

/** CONFIRMED: the stall is booked. REFUND_DUE: the payment was captured but the stall could not be given. */
export interface VendorStallVerifyResult {
  status: 'CONFIRMED' | 'REFUND_DUE';
  stallNumber: string;
  expoZone: string;
  message: string | null;
}

/** RunnerCheckout.data: everything a registration needs besides the runner, race and number. */
type CheckoutData = Omit<Prisma.RunnerRegistrationUncheckedCreateInput, 'userId' | 'raceCategoryId' | 'registrationNumber' | 'dateOfBirth' | 'netAmount'> & {
  dateOfBirth: string;
  netAmount: number;
};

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
    @Optional() private readonly tourism?: TourismPaymentsService,
    @Optional() private readonly sponsor?: SponsorPaymentsService,
    @Optional() private readonly group?: GroupPaymentsService,
    @Optional() private readonly chatGateway?: ChatGateway,
    @Optional() private readonly bibs?: BibsService,
  ) {}

  private assertConfigured() {
    if (!this.gateway.isConfigured()) throw new ServiceUnavailableException('Payments are not available right now.');
  }

  /**
   * Creates (or reuses) the gateway order for one of the signed-in runner's checkouts. The amount
   * always comes from the stored checkout, never from the request.
   */
  async createRunnerOrder(userId: string, checkoutId?: string): Promise<RunnerOrderResponse> {
    this.assertConfigured();

    const checkout = await this.prisma.runnerCheckout.findFirst({
      where: { userId, ...(checkoutId ? { id: checkoutId } : {}) },
      orderBy: { updatedAt: 'desc' },
      include: { user: { select: IDENTITY_SELECT }, raceCategory: true },
    });
    if (!checkout) throw new NotFoundException('There is nothing waiting for payment. Choose a race first.');
    const paid = await this.prisma.runnerRegistration.findFirst({
      where: { userId, raceCategoryId: checkout.raceCategoryId, paymentStatus: PAYMENT_CONFIRMED },
      select: { id: true },
    });
    if (paid) throw new ConflictException(`You are already registered for ${checkout.raceCategory.distance}.`);
    // The race may have filled or closed since it was chosen: do not take money for it then.
    await assertCategoryOpen(this.prisma, checkout.raceCategory, { userId, email: checkout.user.email });
    if (checkout.netAmount < 1) throw new BadRequestException('Nothing to pay for this race.');

    const amountPaise = checkout.netAmount * 100;
    const distance = checkout.raceCategory.distance;
    const prefill = { name: displayName(checkout.user), email: checkout.user.email, contact: checkout.user.phone ?? '' };
    const response = (orderId: string, currency: string): RunnerOrderResponse => ({
      orderId,
      amountPaise,
      currency,
      keyId: this.gateway.keyId(),
      checkoutId: checkout.id,
      distance,
      prefill,
    });

    // Reuse an open order for the same amount so retries and page refreshes do not pile up orders.
    const open = await this.prisma.paymentOrder.findFirst({
      where: { checkoutId: checkout.id, status: 'CREATED', amountPaise },
      orderBy: { createdAt: 'desc' },
    });
    if (open) return response(open.providerOrderId, open.currency);

    // Razorpay receipts are limited to 40 characters.
    const receipt = `RUN-${checkout.id.slice(0, 8)}-${randomBytes(4).toString('hex')}`;
    const order = await this.gateway.createOrder({ amountPaise, receipt, notes: { checkoutId: checkout.id, distance } });
    await this.prisma.paymentOrder.create({
      data: { checkoutId: checkout.id, providerOrderId: order.id, receipt: order.receipt, amountPaise, currency: order.currency },
    });
    return response(order.id, order.currency);
  }

  /** The browser reports a finished payment; the signature proves Razorpay issued it for this order. */
  async verifyRunnerPayment(userId: string, dto: VerifyPaymentDto): Promise<{ paymentStatus: string; registrationNumber: string }> {
    this.assertConfigured();

    const order = await this.prisma.paymentOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { registration: { select: { userId: true } }, checkout: { select: { userId: true } } },
    });
    // Same answer for "no such order" and "someone else's order": do not reveal which.
    const ownerId = order?.checkout?.userId ?? order?.registration?.userId;
    if (!order || ownerId !== userId) throw new NotFoundException('Payment order not found.');

    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('We could not verify this payment. If money was deducted it will be confirmed automatically.');
    }

    const { registrationNumber } = await this.markOrderPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    return { paymentStatus: PAYMENT_CONFIRMED, registrationNumber };
  }

  /**
   * The single place a runner becomes registered. Verify (browser) and the webhook both call it, in
   * any order and any number of times: only the first call changes anything.
   *
   * The money has been taken by now, so the entry is created even if the race filled or closed while
   * the runner was paying (the organisers accept going slightly over capacity). A second payment for
   * a race the runner already holds is recorded and flagged to the admins for refund.
   */
  async markOrderPaid(providerOrderId: string, providerPaymentId: string, method: string | null): Promise<{ changed: boolean; registrationNumber: string }> {
    const found = await this.prisma.paymentOrder.findUnique({
      where: { providerOrderId },
      include: { checkout: { select: { raceCategory: { select: { distance: true } } } } },
    });
    if (!found) throw new NotFoundException('Payment order not found.');

    const outcome = await withRegistrationNumber(found.checkout?.raceCategory.distance ?? '', (newNumber) =>
      this.prisma.$transaction(async (tx) => {
        const order = await tx.paymentOrder.findUnique({
          where: { providerOrderId },
          include: {
            registration: { include: { user: { select: IDENTITY_SELECT }, raceCategory: { select: { distance: true } } } },
            checkout: { include: { user: { select: IDENTITY_SELECT }, raceCategory: { select: { distance: true } } } },
          },
        });
        if (!order) throw new NotFoundException('Payment order not found.');

        const moved = await tx.paymentOrder.updateMany({
          where: { id: order.id, status: { not: 'PAID' } },
          data: { status: 'PAID', providerPaymentId, method, paidAt: new Date(), failureReason: null },
        });
        if (moved.count === 0) {
          if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
            this.logger.warn(`Second payment ${providerPaymentId} arrived for already-paid order ${providerOrderId}; recording REFUND_DUE.`);
            const dupExists = await tx.paymentTransaction.findFirst({
              where: { referenceCode: providerPaymentId.slice(0, 80) },
              select: { id: true },
            });
            if (!dupExists) {
              const dupAmount = Math.round(order.amountPaise / 100);
              await tx.paymentTransaction.create({
                data: {
                  registrationNumber: (order.registration?.registrationNumber ?? order.receipt).slice(0, 64),
                  payerName: (order.checkout ? displayName(order.checkout.user) : 'Runner').slice(0, 120),
                  payerEmail: (order.checkout?.user?.email ?? '').slice(0, 120),
                  distance: (order.checkout?.raceCategory?.distance ?? 'RACE').slice(0, 32),
                  amount: dupAmount,
                  gstAmount: gstShareOfInclusive(dupAmount),
                  method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
                  referenceCode: providerPaymentId.slice(0, 80),
                  status: 'REFUND_DUE',
                  notes: `DUPLICATE PAYMENT — second payment for already-paid order ${providerOrderId} (original ${order.providerPaymentId}). Refund required.`.slice(0, 300),
                },
              });
              await this.notifications.notifyAdmins({
                category: 'PAYMENT',
                title: `Duplicate payment refund due (${providerPaymentId})`,
                message: `Second payment of ₹${dupAmount.toLocaleString('en-IN')} arrived for already-paid order ${providerOrderId}. Refund ${providerPaymentId}.`,
                href: '/admin/payments',
              });
            }
          }
          // Re-read: the other call may have linked the registration after our first look.
          const done = await tx.paymentOrder.findUnique({ where: { providerOrderId }, include: { registration: { select: { registrationNumber: true } } } });
          return { changed: false as const, registrationNumber: done?.registration?.registrationNumber ?? '' };
        }

        const confirmedAt = new Date();
        const amount = order.amountPaise / 100;
        const { checkout } = order;
        let registration: { id: string; registrationNumber: string };
        let duplicate = false;

        if (order.registration) {
          // An order opened before checkouts existed: its registration is already there.
          registration = order.registration;
          await tx.runnerRegistration.update({ where: { id: registration.id }, data: { paymentStatus: PAYMENT_CONFIRMED, paidAt: confirmedAt } });
        } else {
          if (!checkout) throw new NotFoundException('Payment order not found.');
          // Queue payments for one category, so two orders for the same runner cannot both create an entry.
          await tx.$queryRaw`SELECT id FROM race_categories WHERE id = ${checkout.raceCategoryId}::uuid FOR UPDATE`;
          const existing = await tx.runnerRegistration.findFirst({
            where: { userId: checkout.userId, raceCategoryId: checkout.raceCategoryId },
            select: { id: true, registrationNumber: true, paymentStatus: true },
          });
          const data = checkout.data as unknown as CheckoutData;
          const priceChanged = data.netAmount !== amount;
          const entry = {
            ...data,
            dateOfBirth: new Date(data.dateOfBirth),
            // What was actually charged, if the race was re-priced after this order was opened.
            ...(priceChanged ? { baseFee: amount, grossAmount: amount, discountAmount: 0, couponCode: null } : {}),
            netAmount: amount,
            paymentStatus: PAYMENT_CONFIRMED,
            paidAt: confirmedAt,
          };
          if (existing && isPaid(existing.paymentStatus)) {
            duplicate = true;
            registration = existing;
          } else if (existing) {
            registration = await tx.runnerRegistration.update({ where: { id: existing.id }, data: entry });
          } else {
            registration = await tx.runnerRegistration.create({
              data: { ...entry, userId: checkout.userId, raceCategoryId: checkout.raceCategoryId, registrationNumber: newNumber },
            });
          }
          await tx.runnerDraft.deleteMany({ where: { userId: checkout.userId } });
          if (checkout.lateAppealId) {
            await tx.runnerLateAppeal.updateMany({ where: { id: checkout.lateAppealId, status: 'APPROVED' }, data: { status: 'USED', usedAt: confirmedAt } });
          }
          await tx.paymentOrder.updateMany({ where: { id: order.id }, data: { registrationId: registration.id } });
        }

        const payer = (checkout ?? order.registration)!;
        await tx.paymentTransaction.create({
          data: {
            registrationNumber: registration.registrationNumber,
            payerName: displayName(payer.user),
            payerEmail: payer.user.email,
            distance: payer.raceCategory.distance,
            amount,
            gstAmount: gstShareOfInclusive(amount),
            method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
            referenceCode: providerPaymentId.slice(0, 80),
            status: 'CAPTURED',
            notes: `${duplicate ? 'DUPLICATE PAYMENT, refund due. ' : ''}Razorpay order ${providerOrderId}`,
          },
        });
        this.logger.log(`Payment confirmed: ${registration.registrationNumber} (${providerPaymentId})${duplicate ? ' DUPLICATE' : ''}`);
        return {
          changed: true as const,
          duplicate,
          registrationId: registration.id,
          userId: payer.userId,
          registrationNumber: registration.registrationNumber,
          distance: payer.raceCategory.distance,
          payerName: displayName(payer.user),
        };
      }),
    );

    if (outcome.changed && this.bibs && !outcome.duplicate) {
      // Best-effort after payment commits: a bib failure must never roll back a confirmed payment.
      try {
        await this.prisma.$transaction((tx) =>
          this.bibs!.autoAssignForRegistration(tx, outcome.registrationId, { note: 'Auto-assigned on payment confirmation' }),
        );
      } catch (err) {
        this.logger.error(
          `Bib auto-allocation failed after payment ${outcome.registrationNumber}: ${(err as Error).message}`,
        );
      }
    }

    if (outcome.changed) {
      const href = `/dashboard/runner?reg=${encodeURIComponent(outcome.registrationNumber)}`;
      await Promise.all([
        this.notifications.notifyUser({
          userId: outcome.userId,
          category: 'PAYMENT',
          title: outcome.duplicate ? `Second payment received (${outcome.distance})` : `You are registered (${outcome.distance})`,
          message: outcome.duplicate
            ? `You were already registered (${outcome.registrationNumber}). The extra payment will be refunded.`
            : `Your payment is confirmed. Registration ${outcome.registrationNumber}.`,
          href,
        }),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: outcome.duplicate ? `Refund due: ${outcome.registrationNumber}` : `New runner registration: ${outcome.distance}`,
          message: outcome.duplicate
            ? `${outcome.payerName} paid twice for ${outcome.distance}. Refund payment ${providerPaymentId}.`
            : `${outcome.payerName} paid and registered for ${outcome.distance} (${outcome.registrationNumber}).`,
          href: '/admin/registrations',
        }),
      ]);
    }
    return { changed: outcome.changed, registrationNumber: outcome.registrationNumber };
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
          if (!(error instanceof NotFoundException)) throw error;
          try {
            await this.markVendorStallOrderPaid(orderId, paymentId, payment?.method ?? null);
          } catch (stallErr) {
            if (!(stallErr instanceof NotFoundException)) throw stallErr;
            try {
              if (!this.tourism) throw new NotFoundException();
              await this.tourism.markPaid(orderId, paymentId, payment?.method ?? null);
            } catch (tourErr) {
              if (!(tourErr instanceof NotFoundException)) throw tourErr;
              try {
                if (!this.sponsor) throw new NotFoundException();
                await this.sponsor.markPaid(orderId, paymentId, payment?.method ?? null);
              } catch (sponsorErr) {
                if (!(sponsorErr instanceof NotFoundException)) throw sponsorErr;
                try {
                  if (!this.group) throw new NotFoundException();
                  await this.group.markPaid(orderId, paymentId, payment?.method ?? null);
                } catch (groupErr) {
                  if (!(groupErr instanceof NotFoundException)) throw groupErr;
                  this.logger.warn(`Webhook ${type} for unknown order ${orderId}; ignored.`);
                }
              }
            }
          }
        }
      }
    } else if (type === 'payment.failed') {
      const orderId = payment?.order_id;
      if (orderId) {
        const failureReason = (payment?.error_description ?? 'Payment failed').slice(0, 300);
        await this.prisma.paymentOrder.updateMany({
          where: { providerOrderId: orderId, status: 'CREATED' },
          data: { failureReason },
        });
        await this.prisma.groupPaymentOrder?.updateMany({
          where: { providerOrderId: orderId, status: 'CREATED' },
          data: { status: 'FAILED', failureReason },
        });
        await this.tourism?.markFailed(orderId, failureReason);
        await this.sponsor?.markFailed(orderId, failureReason);
        // A failed stall payment frees the stall at once instead of keeping it held for the full checkout window.
        const stallOrder = await this.prisma.vendorStallOrder.findUnique({ where: { providerOrderId: orderId }, select: { id: true, status: true, stallId: true, vendorId: true } });
        if (stallOrder && stallOrder.status === STALL_ORDER_STATUS.CREATED) {
          await this.prisma.vendorStallOrder.update({ where: { id: stallOrder.id }, data: { failureReason } });
          if (stallOrder.stallId && stallOrder.vendorId) {
            await this.prisma.expoStall.updateMany({
              where: { id: stallOrder.stallId, heldByVendorId: stallOrder.vendorId },
              data: { heldByVendorId: null, heldUntil: null },
            });
          }
        }
      }
    }

    await this.prisma.paymentEvent.update({ where: { id: eventRowId }, data: { processedAt: new Date() } });
    return { received: true };
  }

  /**
   * Creates or reuses a Razorpay order for an approved vendor buying a released stall. The stall is held for this
   * vendor for STALL_HOLD_MINUTES so no other vendor can open checkout for it at the same time.
   */
  async createVendorStallOrder(userId: string, stallId: string): Promise<VendorStallOrderResponse> {
    this.assertConfigured();

    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { ...IDENTITY_SELECT, status: true } },
        expoStalls: { select: { id: true, stallNumber: true } },
      },
    });
    if (!vendor) throw new NotFoundException('Vendor profile not found.');
    if (vendor.status === 'pending') throw new BadRequestException('Your vendor application must be approved before you can book a stall.');
    if (vendor.status === 'rejected' || vendor.user.status === 'SUSPENDED') {
      throw new BadRequestException('Your vendor account cannot book a stall right now. Please contact the expo desk.');
    }

    const stall = await this.prisma.expoStall.findUnique({ where: { id: stallId } });
    if (!stall) throw new NotFoundException('Stall not found.');
    if (stall.status !== 'AVAILABLE' || stall.vendorId) {
      throw new ConflictException(`Stall ${stall.stallNumber} is no longer available.`);
    }
    if (!categoryAllowed(stall.allowedCategory, vendor.stallCategory)) {
      throw new BadRequestException(`Stall ${stall.stallNumber} is reserved for "${stall.allowedCategory}" vendors.`);
    }
    if (stall.fee < 1) {
      throw new BadRequestException('This stall does not have an online fee configured.');
    }
    if (vendor.electricPowerRequired && stall.powerFee == null) {
      throw new BadRequestException(`Stall ${stall.stallNumber} has no power point. Pick a stall with power, or untick "Electricity needed" on your business profile.`);
    }

    const now = new Date();
    // Approval-first gate: vendor must have an active APPROVED interest for this exact stall (within its 12-hour window).
    const approvedInterest = await this.prisma.expoStallInterest.findFirst({
      where: { stallId: stall.id, vendorId: vendor.id, status: STALL_INTEREST_STATUS.APPROVED },
      orderBy: { approvedAt: 'desc' },
    });
    if (!approvedInterest) {
      throw new BadRequestException(
        `Express interest in stall ${stall.stallNumber} first. Payment opens only after the organisers approve your request.`,
      );
    }
    if (approvedInterest.paymentExpiresAt && approvedInterest.paymentExpiresAt <= now) {
      await this.prisma.expoStallInterest.updateMany({
        where: { id: approvedInterest.id, status: STALL_INTEREST_STATUS.APPROVED },
        data: { status: STALL_INTEREST_STATUS.EXPIRED, decidedAt: now },
      });
      await this.prisma.expoStall.updateMany({
        where: { id: stall.id, heldByVendorId: vendor.id, vendorId: null },
        data: { heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      throw new ConflictException(`Your 12-hour payment window for stall ${stall.stallNumber} has expired. The stall is open again.`);
    }

    // Keep the approval hold (up to paymentExpiresAt) intact while checking out.
    const checkoutUntil = approvedInterest.paymentExpiresAt ?? new Date(now.getTime() + STALL_HOLD_MINUTES * 60_000);
    const heldUntil = checkoutUntil;
    const holdKind = STALL_HOLD_KIND.PAY;
    const held = await this.prisma.expoStall.updateMany({
      where: {
        id: stall.id,
        status: 'AVAILABLE',
        vendorId: null,
        OR: [{ heldUntil: null }, { heldUntil: { lt: now } }, { heldByVendorId: vendor.id }],
      },
      data: { heldByVendorId: vendor.id, heldUntil, holdKind },
    });
    if (held.count === 0) {
      throw new ConflictException(`Another vendor is holding stall ${stall.stallNumber} right now. Pick another stall or contact the expo desk.`);
    }

    // The stall fee plus, for vendors who need electricity, the stall's power charge (both incl. GST).
    const powerFeePaise = vendor.electricPowerRequired ? (stall.powerFee ?? 0) * 100 : 0;
    const amountPaise = stall.fee * 100 + powerFeePaise;
    const prefill = { name: displayName(vendor.user), email: vendor.user.email, contact: vendor.user.phone ?? '' };

    const open = await this.prisma.vendorStallOrder.findFirst({
      where: { vendorId: vendor.id, stallId: stall.id, status: STALL_ORDER_STATUS.CREATED, amountPaise },
      orderBy: { createdAt: 'desc' },
    });
    if (open) {
      return {
        orderId: open.providerOrderId,
        amountPaise,
        currency: open.currency,
        keyId: this.gateway.keyId(),
        stallId: stall.id,
        stallNumber: stall.stallNumber,
        holdExpiresAt: heldUntil.toISOString(),
        prefill,
      };
    }

    const receipt = `STALL-${stall.stallNumber}-${randomBytes(4).toString('hex')}`.slice(0, 40);
    const order = await this.gateway.createOrder({
      amountPaise,
      receipt,
      notes: { stallNumber: stall.stallNumber, vendorId: vendor.id },
    });
    await this.prisma.vendorStallOrder.create({
      data: {
        stallId: stall.id,
        vendorId: vendor.id,
        stallNumber: stall.stallNumber,
        businessName: vendor.businessName,
        payerEmail: vendor.user.email,
        providerOrderId: order.id,
        receipt: order.receipt,
        amountPaise,
        powerFeePaise,
        currency: order.currency,
      },
    });
    return {
      orderId: order.id,
      amountPaise,
      currency: order.currency,
      keyId: this.gateway.keyId(),
      stallId: stall.id,
      stallNumber: stall.stallNumber,
      holdExpiresAt: heldUntil.toISOString(),
      prefill,
    };
  }

  /** Verifies the Checkout signature, then confirms the stall (or flags a refund if the stall was lost meanwhile). */
  async verifyVendorStallPayment(userId: string, dto: VerifyPaymentDto): Promise<VendorStallVerifyResult> {
    this.assertConfigured();

    const order = await this.prisma.vendorStallOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { vendor: { select: { userId: true } } },
    });
    if (!order || order.vendor?.userId !== userId) throw new NotFoundException('Stall payment order not found.');

    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Stall payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('We could not verify this payment. If money was deducted it will be confirmed automatically.');
    }

    await this.markVendorStallOrderPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    const final = await this.prisma.vendorStallOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { stall: { select: { stallNumber: true, expoZone: true } } },
    });
    return {
      status: final?.status === STALL_ORDER_STATUS.PAID ? 'CONFIRMED' : 'REFUND_DUE',
      stallNumber: final?.stall?.stallNumber ?? final?.stallNumber ?? '',
      expoZone: final?.stall?.expoZone ?? '',
      message: final?.status === STALL_ORDER_STATUS.PAID ? null : final?.failureReason ?? 'This stall could not be confirmed. Your payment will be refunded.',
    };
  }

  /**
   * The single place a stall payment is booked. Verify (browser) and the webhook both call it, any number of times.
   * It never throws for "stall already taken": money has been captured, so the order is kept as REFUND_DUE, the
   * payment is still written to the ledger, and admins are told to refund it. That way the webhook always gets a
   * 2xx and Razorpay stops retrying.
   */
  async markVendorStallOrderPaid(providerOrderId: string, providerPaymentId: string, method: string | null): Promise<{ changed: boolean }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const order = await tx.vendorStallOrder.findUnique({
        where: { providerOrderId },
        include: { stall: true, vendor: { include: { user: { select: { ...IDENTITY_SELECT, status: true } } } } },
      });
      if (!order) throw new NotFoundException('Stall payment order not found.');
      // Serialise all stall payments of one vendor (two tabs paying for two stalls must not both win).
      if (order.vendorId) await tx.$queryRaw`SELECT id FROM vendor_profiles WHERE id = ${order.vendorId}::uuid FOR UPDATE`;

      const now = new Date();
      // Claim the order first: a second call (webhook after verify, or a retry) stops here.
      const moved = await tx.vendorStallOrder.updateMany({
        where: { id: order.id, status: STALL_ORDER_STATUS.CREATED },
        data: { status: STALL_ORDER_STATUS.PAID, providerPaymentId, method, paidAt: now },
      });
      if (moved.count === 0) {
        if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
          this.logger.warn(`Second payment ${providerPaymentId} for stall order ${providerOrderId}; refund it in the gateway.`);
        }
        return { changed: false as const };
      }

      const vendor = order.vendor;
      const stall = order.stall;
      let refundReason: string | null = null;
      if (!vendor) refundReason = 'The vendor account no longer exists.';
      else if (vendor.status === 'rejected' || vendor.user.status === 'SUSPENDED') refundReason = 'The vendor account is not active.';
      else if (!stall) refundReason = 'The stall was withdrawn by the organisers.';

      if (!refundReason && vendor && stall) {
        // A real captured payment wins over a mere checkout hold; it only fails if the stall is sold or disabled.
        const claimed = await tx.expoStall.updateMany({
          where: { id: stall.id, status: 'AVAILABLE', vendorId: null },
          data: { status: 'ALLOCATED', vendorId: vendor.id, allocatedAt: now, heldByVendorId: null, heldUntil: null, holdKind: null },
        });
        if (claimed.count === 0) refundReason = `Stall ${stall.stallNumber} was taken or withdrawn before your payment completed.`;
      }

      const stallNumber = stall?.stallNumber ?? order.stallNumber ?? '—';
      const feeInr = Math.round(order.amountPaise / 100);
      await tx.paymentTransaction.create({
        data: {
          registrationNumber: `STALL-${stallNumber}`.slice(0, 64),
          payerName: (vendor?.businessName ?? order.businessName ?? 'Expo vendor').slice(0, 120),
          payerEmail: vendor?.user.email ?? order.payerEmail ?? '',
          distance: EXPO_STALL_LEDGER_LABEL,
          amount: feeInr,
          gstAmount: gstShareOfInclusive(feeInr),
          method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
          referenceCode: providerPaymentId.slice(0, 80),
          status: 'CAPTURED',
          notes: (refundReason ? `REFUND DUE — expo stall ${stallNumber} (${providerOrderId}): ${refundReason}` : `Expo stall ${stallNumber} (${providerOrderId})`).slice(0, 300),
        },
      });

      if (refundReason) {
        await tx.vendorStallOrder.update({
          where: { id: order.id },
          data: { status: STALL_ORDER_STATUS.REFUND_DUE, failureReason: refundReason.slice(0, 300) },
        });
        if (stall && vendor) {
          await tx.expoStall.updateMany({ where: { id: stall.id, heldByVendorId: vendor.id }, data: { heldByVendorId: null, heldUntil: null, holdKind: null } });
        }
        return { changed: true as const, confirmed: false, userId: vendor?.userId ?? null, businessName: vendor?.businessName ?? order.businessName ?? 'Vendor', stallNumber, expoZone: stall?.expoZone ?? '', refundReason, soldOutUserIds: [] as string[] };
      }

      // Confirm the winner's interest record.
      await tx.expoStallInterest.updateMany({
        where: { stallId: stall!.id, vendorId: vendor!.id, status: STALL_INTEREST_STATUS.APPROVED },
        data: { status: STALL_INTEREST_STATUS.CONFIRMED, confirmedAt: now },
      });

      // Notify every other vendor who had an active interest in this stall that it has been sold.
      const others = await tx.expoStallInterest.findMany({
        where: {
          stallId: stall!.id,
          vendorId: { not: vendor!.id },
          status: { in: [STALL_INTEREST_STATUS.PENDING, STALL_INTEREST_STATUS.APPROVED] },
        },
        include: { vendor: { select: { id: true, userId: true } } },
      });
      if (others.length > 0) {
        await tx.expoStallInterest.updateMany({
          where: { id: { in: others.map((o) => o.id) } },
          data: { status: STALL_INTEREST_STATUS.SOLD_TO_OTHER, decidedAt: now },
        });
        for (const o of others) {
          await tx.vendorMessage.create({
            data: {
              vendorId: o.vendorId,
              authorRole: 'SYSTEM',
              body: `Stall ${stall!.stallNumber} has been sold to another vendor. You can apply for another available stall.`,
              internal: false,
            },
          });
        }
      }
      await tx.vendorMessage.create({
        data: {
          vendorId: vendor!.id,
          authorRole: 'SYSTEM',
          body: `Payment confirmed for stall ${stall!.stallNumber} (${stall!.expoZone}). Your booking is complete.`,
          internal: false,
        },
      });

      await tx.vendorProfile.update({
        where: { id: vendor!.id },
        data: { ...stallMirror(stall!, now), adminNotes: stall!.notes ?? vendor!.adminNotes },
      });
      return {
        changed: true as const,
        confirmed: true,
        userId: vendor!.userId,
        businessName: vendor!.businessName,
        stallNumber,
        expoZone: stall!.expoZone,
        refundReason: null,
        soldOutUserIds: Array.from(new Set(others.map((o) => o.vendor.userId))),
      };
    });

    if (!outcome.changed) return { changed: false };
    const notes: Promise<unknown>[] = [];
    if (outcome.confirmed) {
      if (outcome.userId) {
        notes.push(
          this.notifications.notifyUser({
            userId: outcome.userId,
            category: 'PAYMENT',
            title: `Stall ${outcome.stallNumber} confirmed`,
            message: `Payment received. Stall ${outcome.stallNumber} (${outcome.expoZone}) is now booked for ${outcome.businessName}.`,
            href: '/dashboard/vendor/stall',
          }),
        );
      }
      if (outcome.soldOutUserIds.length > 0) {
        notes.push(
          this.notifications.notifyUsers({
            userIds: outcome.soldOutUserIds,
            category: 'APPROVAL',
            title: `Stall ${outcome.stallNumber} has been sold`,
            message: `Stall ${outcome.stallNumber} has been sold to another vendor. Please apply for another available stall.`,
            href: '/dashboard/vendor/stalls',
          }),
        );
      }
      notes.push(
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Stall ${outcome.stallNumber} sold`,
          message: `${outcome.businessName} paid for stall ${outcome.stallNumber} (${outcome.expoZone}).`,
          href: '/admin/vendors',
        }),
      );
      try {
        const liveUsers = [outcome.userId, ...outcome.soldOutUserIds].filter((u): u is string => Boolean(u));
        for (const uid of new Set(liveUsers)) this.chatGateway?.notifyUser(uid, 'vendor:update', {});
        const admins = await this.prisma.user.findMany({ where: { role: Role.SUPER_ADMIN }, select: { id: true } });
        for (const a of admins) this.chatGateway?.notifyUser(a.id, 'vendor:update', {});
      } catch {
        /* best-effort live socket emit */
      }
    } else {
      if (outcome.userId) {
        notes.push(
          this.notifications.notifyUser({
            userId: outcome.userId,
            category: 'PAYMENT',
            title: 'Stall payment will be refunded',
            message: `We received your payment, but it could not be used: ${outcome.refundReason} The organisers will refund it in full.`,
            href: '/dashboard/vendor/payments',
          }),
        );
      }
      notes.push(
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Refund needed: stall payment by ${outcome.businessName}`,
          message: `${outcome.refundReason} Refund it in Razorpay and mark it refunded.`,
          href: '/admin/stall-payments',
        }),
      );
    }
    await Promise.all(notes);
    return { changed: true };
  }
}
