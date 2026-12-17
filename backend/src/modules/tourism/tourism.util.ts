import { Prisma } from '@prisma/client';
import { BOOKING_STATUS, ORDER_STATUS, REFUND_STATUS, holdsCapacity } from './tourism.rules';

type Tx = Prisma.TransactionClient;

/**
 * Bookings that currently use up capacity on a package (see holdsCapacity), read inside the transaction that
 * holds the package lock.
 */
export async function holdingBookings(tx: Tx, packageId: string, start: Date, end: Date, now: Date, opts: { committedOnly?: boolean; excludeId?: string } = {}) {
  const rows = await tx.tourismBooking.findMany({
    where: {
      packageId,
      status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN] },
      startDate: { lt: end },
      endDate: { gt: start },
      ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}),
    },
    select: { status: true, startDate: true, endDate: true, units: true, respondBy: true, payBy: true },
  });
  return rows.filter((b) => holdsCapacity(b, now, opts.committedOnly));
}

/** Serialises everything that changes one package's inventory (requests, acceptances, payments). */
export async function lockPackage(tx: Tx, packageId: string) {
  await tx.$queryRaw`SELECT id FROM tourism_packages WHERE id = ${packageId}::uuid FOR UPDATE`;
}

/**
 * Cancels the open bookings of a guest or partner whose account is being deleted, inside the deleting transaction.
 * Paid bookings are flagged for refund. Returns how many refunds staff must make.
 */
export async function cancelTourismBookingsForDeletedAccount(tx: Tx, userId: string): Promise<number> {
  const profile = await tx.tourismProfile.findUnique({ where: { userId }, select: { id: true } });
  const who: Prisma.TourismBookingWhereInput[] = [{ userId }];
  if (profile) who.push({ partnerId: profile.id });
  const now = new Date();
  await tx.tourismBooking.updateMany({
    where: { OR: who, status: { in: [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.AWAITING_PAYMENT] } },
    data: { status: BOOKING_STATUS.CANCELLED, cancelledAt: now, cancelledBy: 'SYSTEM', cancelReason: 'Account deleted.' },
  });
  const paid = await tx.tourismBooking.findMany({ where: { OR: who, status: BOOKING_STATUS.CONFIRMED }, select: { id: true } });
  if (paid.length) {
    const ids = paid.map((b) => b.id);
    await tx.tourismBooking.updateMany({
      where: { id: { in: ids } },
      data: { status: BOOKING_STATUS.CANCELLED, cancelledAt: now, cancelledBy: 'SYSTEM', cancelReason: 'Account deleted.', refundStatus: REFUND_STATUS.DUE },
    });
    await tx.tourismBookingOrder.updateMany({
      where: { bookingId: { in: ids }, status: ORDER_STATUS.PAID },
      data: { status: ORDER_STATUS.REFUND_DUE, failureReason: 'Booking cancelled because an account was deleted.' },
    });
  }
  return paid.length;
}
