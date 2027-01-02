import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { gstShareOfInclusive } from '../../common/constants/payments';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT, displayName } from '../users/users.service';
import { BOOKING_STATUS, ORDER_STATUS, REFUND_STATUS, TOURISM_LEDGER_LABEL, eachDay, firstFullDay, holdsCapacity } from '../tourism/tourism.rules';
import { holdingBookings, lockPackage } from '../tourism/tourism.util';
import { PaymentGateway } from './payment.gateway';
import { VerifyPaymentDto } from './dto/payments.dto';

export interface TourismOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  bookingId: string;
  reference: string;
  /** Until when the guest can pay (ISO). */
  payBy: string | null;
  prefill: { name: string; email: string; contact: string };
}

/** CONFIRMED: the booking is paid and confirmed. REFUND_DUE: the money arrived but the booking could not be kept. */
export interface TourismVerifyResult {
  status: 'CONFIRMED' | 'REFUND_DUE';
  reference: string;
  message: string | null;
}

/**
 * Paying for an accepted tourism booking through Razorpay Checkout, with the same guarantees as the other payments:
 * the amount comes from the stored booking, verify and webhook confirm a payment exactly once, and a payment that
 * arrives for a booking that can no longer be kept is recorded as REFUND_DUE instead of failing.
 */
@Injectable()
export class TourismPaymentsService {
  private readonly logger = new Logger(TourismPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private assertConfigured() {
    if (!this.gateway.isConfigured()) throw new ServiceUnavailableException('Payments are not available right now.');
  }

  async createOrder(userId: string, bookingId: string): Promise<TourismOrderResponse> {
    this.assertConfigured();
    const booking = await this.prisma.tourismBooking.findFirst({ where: { id: bookingId, userId }, include: { user: { select: IDENTITY_SELECT } } });
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.status === BOOKING_STATUS.CONFIRMED || booking.status === BOOKING_STATUS.CHECKED_IN) throw new ConflictException('This booking is already paid.');
    if (booking.status !== BOOKING_STATUS.AWAITING_PAYMENT) throw new BadRequestException('This booking is not waiting for payment.');
    if (booking.payBy && booking.payBy <= new Date()) throw new BadRequestException('The time to pay for this booking has passed. Please request it again.');
    if (booking.totalInr < 1) throw new BadRequestException('Nothing to pay for this booking.');

    const amountPaise = booking.totalInr * 100;
    const prefill = {
      name: booking.user ? displayName(booking.user) : booking.guestName,
      email: booking.user?.email ?? booking.guestEmail,
      contact: booking.guestPhone,
    };
    const base = { amountPaise, keyId: this.gateway.keyId(), bookingId: booking.id, reference: booking.reference, payBy: booking.payBy?.toISOString() ?? null, prefill };

    // Reuse an open order for the same amount so retries and refreshes do not pile up orders.
    const open = await this.prisma.tourismBookingOrder.findFirst({
      where: { bookingId: booking.id, status: ORDER_STATUS.CREATED, amountPaise },
      orderBy: { createdAt: 'desc' },
    });
    if (open) return { ...base, orderId: open.providerOrderId, currency: open.currency };

    const receipt = `${booking.reference}-${randomBytes(4).toString('hex')}`.slice(0, 40);
    const order = await this.gateway.createOrder({ amountPaise, receipt, notes: { bookingReference: booking.reference } });
    await this.prisma.tourismBookingOrder.create({
      data: { bookingId: booking.id, providerOrderId: order.id, receipt: order.receipt, amountPaise, currency: order.currency },
    });
    return { ...base, orderId: order.id, currency: order.currency };
  }

  async verify(userId: string, dto: VerifyPaymentDto): Promise<TourismVerifyResult> {
    this.assertConfigured();
    const order = await this.prisma.tourismBookingOrder.findUnique({
      where: { providerOrderId: dto.razorpay_order_id },
      include: { booking: { select: { userId: true } } },
    });
    // Same answer for "no such order" and "someone else's order".
    if (!order || order.booking.userId !== userId) throw new NotFoundException('Payment order not found.');
    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Tourism payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('We could not verify this payment. If money was deducted it will be confirmed automatically.');
    }
    await this.markPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    const final = await this.prisma.tourismBookingOrder.findUnique({ where: { providerOrderId: dto.razorpay_order_id }, include: { booking: true } });
    const confirmed = final?.status === ORDER_STATUS.PAID;
    return {
      status: confirmed ? 'CONFIRMED' : 'REFUND_DUE',
      reference: final?.booking.reference ?? '',
      message: confirmed ? null : (final?.failureReason ?? 'This booking could not be confirmed. Your payment will be refunded.'),
    };
  }

  /**
   * The single place a tourism payment is booked; verify and the webhook both call it, any number of times.
   * Throws NotFoundException only when the order is not a tourism order (so the webhook can try other kinds).
   */
  async markPaid(providerOrderId: string, providerPaymentId: string, method: string | null): Promise<{ changed: boolean }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const order = await tx.tourismBookingOrder.findUnique({ where: { providerOrderId }, include: { booking: { include: { partner: { select: { userId: true } } } } } });
      if (!order) throw new NotFoundException('Tourism payment order not found.');
      const b = order.booking;
      if (b.packageId) await lockPackage(tx, b.packageId);

      const now = new Date();
      // Claim the order first: a second call (webhook after verify, or a retry) stops here.
      const moved = await tx.tourismBookingOrder.updateMany({
        where: { id: order.id, status: ORDER_STATUS.CREATED },
        data: { status: ORDER_STATUS.PAID, providerPaymentId, method, paidAt: now, failureReason: null },
      });
      if (moved.count === 0) {
        if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
          this.logger.warn(`Second payment ${providerPaymentId} for tourism order ${providerOrderId}; recording REFUND_DUE.`);
          const dupExists = await tx.paymentTransaction.findFirst({
            where: { referenceCode: providerPaymentId.slice(0, 80) },
            select: { id: true },
          });
          if (!dupExists) {
            const dupAmount = Math.round(order.amountPaise / 100);
            await tx.paymentTransaction.create({
              data: {
                registrationNumber: b.reference.slice(0, 64),
                payerName: b.guestName.slice(0, 120),
                payerEmail: b.guestEmail.slice(0, 120),
                distance: TOURISM_LEDGER_LABEL,
                amount: dupAmount,
                gstAmount: gstShareOfInclusive(dupAmount),
                method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
                referenceCode: providerPaymentId.slice(0, 80),
                status: 'REFUND_DUE',
                notes: `DUPLICATE PAYMENT — second payment for already-paid tourism booking ${b.reference} (${providerOrderId}). Refund required.`.slice(0, 300),
              },
            });
            await this.notifications.notifyAdmins({
              category: 'PAYMENT',
              title: `Duplicate tourism payment refund due (${b.reference})`,
              message: `Second payment of ₹${dupAmount.toLocaleString('en-IN')} arrived for already-paid booking ${b.reference} (${providerOrderId}). Refund ${providerPaymentId}.`,
              href: '/admin/payments',
            });
          }
        }
        return { changed: false as const };
      }

      // A payment still counts if it arrives a little after the deadline, as long as the places are still free.
      const current = await tx.tourismBooking.findUnique({ where: { id: b.id } });
      let refundReason: string | null = null;
      const payable = current && (current.status === BOOKING_STATUS.AWAITING_PAYMENT || (current.status === BOOKING_STATUS.EXPIRED && current.acceptedAt));
      if (!current || !payable) {
        refundReason =
          current?.status === BOOKING_STATUS.CONFIRMED || current?.status === BOOKING_STATUS.CHECKED_IN
            ? 'This booking was already paid.'
            : 'This booking was cancelled or declined before the payment completed.';
      } else if (order.amountPaise !== current.totalInr * 100) {
        // Staff changed the price after this order was created: the old amount is returned and the guest pays the new one.
        refundReason = 'The organisers changed the booking price before this payment completed. Please pay the new amount.';
      } else if (current.packageId) {
        const pkg = await tx.tourismPackage.findUnique({ where: { id: current.packageId }, select: { capacityPerDay: true, totalCapacity: true } });
        const holding = await holdingBookings(tx, current.packageId, current.startDate, current.endDate, now, { committedOnly: true, excludeId: current.id });
        const full = pkg ? firstFullDay(eachDay(current.startDate, current.endDate), pkg.capacityPerDay, holding, current.units) : null;
        if (full) {
          refundReason = `The places were given to other guests after the payment deadline (${full}).`;
        } else if (pkg && pkg.totalCapacity != null) {
          const allActive = await tx.tourismBooking.findMany({
            where: {
              packageId: current.packageId,
              id: { not: current.id },
              status: { in: [BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.NO_SHOW] },
            },
            select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
          });
          const usedTotal = allActive.filter((x) => x.status === BOOKING_STATUS.NO_SHOW || holdsCapacity(x, now)).reduce((sum, x) => sum + x.units, 0);
          if (usedTotal + current.units > pkg.totalCapacity) {
            refundReason = `All total slots (${pkg.totalCapacity}) were taken by other guests after the payment deadline.`;
          }
        }
      }

      const amountInr = Math.round(order.amountPaise / 100);
      await tx.paymentTransaction.create({
        data: {
          registrationNumber: b.reference,
          payerName: b.guestName.slice(0, 120),
          payerEmail: b.guestEmail.slice(0, 160),
          distance: TOURISM_LEDGER_LABEL,
          amount: amountInr,
          // Collected for the partner: their own GST applies, so none is counted as the organisers' here.
          gstAmount: 0,
          method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
          referenceCode: providerPaymentId.slice(0, 80),
          status: 'CAPTURED',
          notes: (refundReason
            ? `REFUND DUE — tourism booking ${b.reference} (${providerOrderId}): ${refundReason}`
            : `Tourism booking ${b.reference} — ${b.partnerName} (${providerOrderId})`
          ).slice(0, 300),
        },
      });

      if (refundReason) {
        await tx.tourismBookingOrder.update({ where: { id: order.id }, data: { status: ORDER_STATUS.REFUND_DUE, failureReason: refundReason.slice(0, 300) } });
        await tx.tourismBooking.update({ where: { id: b.id }, data: { refundStatus: REFUND_STATUS.DUE } });
        return { changed: true as const, confirmed: false, b, refundReason };
      }
      await tx.tourismBooking.update({ where: { id: b.id }, data: { status: BOOKING_STATUS.CONFIRMED, paidAt: now } });
      return { changed: true as const, confirmed: true, b, refundReason: null };
    });

    if (!outcome.changed || !this.notifications) return { changed: outcome.changed };
    const { b } = outcome;
    if (outcome.confirmed) {
      await Promise.all([
        b.userId
          ? this.notifications.notifyUser({
              userId: b.userId,
              category: 'PAYMENT',
              title: `Booking ${b.reference} confirmed`,
              message: `Payment received. "${b.packageTitle}" with ${b.partnerName} is confirmed. The partner's contact details are on your trip.`,
              href: '/trips',
            })
          : Promise.resolve(),
        b.partner?.userId
          ? this.notifications.notifyUser({
              userId: b.partner.userId,
              category: 'PAYMENT',
              title: `Booking ${b.reference} paid`,
              message: `${b.guestName} paid for "${b.packageTitle}". The booking is confirmed.`,
              href: '/dashboard/tourism/bookings',
            })
          : Promise.resolve(),
      ]);
    } else {
      await Promise.all([
        b.userId
          ? this.notifications.notifyUser({
              userId: b.userId,
              category: 'PAYMENT',
              title: 'Tourism payment will be refunded',
              message: `We received your payment for ${b.reference}, but it could not be used: ${outcome.refundReason} It will be refunded in full.`,
              href: '/trips',
            })
          : Promise.resolve(),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Refund needed: tourism booking ${b.reference}`,
          message: `${outcome.refundReason} Refund it in Razorpay and mark it refunded.`,
          href: '/admin/tourism',
        }),
      ]);
    }
    return { changed: true };
  }

  /** A failed attempt is recorded on the order; the booking stays payable until its deadline. */
  async markFailed(providerOrderId: string, reason: string) {
    await this.prisma.tourismBookingOrder.updateMany({ where: { providerOrderId, status: ORDER_STATUS.CREATED }, data: { failureReason: reason.slice(0, 300) } });
  }
}
