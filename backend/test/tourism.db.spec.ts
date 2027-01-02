import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PaymentGateway, type GatewayOrder } from '../src/modules/payments/payment.gateway';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { TourismPaymentsService } from '../src/modules/payments/tourism-payments.service';
import type { StorageService } from '../src/modules/storage/storage.service';
import type { CreateTourismPackageDto } from '../src/modules/tourism/dto/tourism.dto';
import { addDays, dayKey, todayInIndia } from '../src/modules/tourism/tourism.rules';
import { TourismService } from '../src/modules/tourism/tourism.service';
import { cancelTourismBookingsForDeletedAccount } from '../src/modules/tourism/tourism.util';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Tourism marketplace end to end against a real PostgreSQL database with all migrations applied: partner packages,
 * staff review, booking requests competing for the last room (row locks), partner acceptance, Razorpay payment
 * (verify + webhook, once only), late payments, cancellations, refunds and account deletion.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database, e.g.
 *   TEST_DATABASE_URL=postgresql://postgres@localhost:55432/rajgir_rehearsal npm test
 * NEVER point it at a shared or production database: it creates and deletes rows.
 */
const url = process.env.TEST_DATABASE_URL;

async function failure(promise: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    const body = err.getResponse() as string | { message: string };
    return { status: err.getStatus(), message: typeof body === 'string' ? body : String(body.message) };
  }
  assert.fail('expected the call to fail');
}

class FakeGateway extends PaymentGateway {
  n = 0;
  isConfigured() {
    return true;
  }
  keyId() {
    return 'rzp_test_fake';
  }
  async createOrder(input: { amountPaise: number; receipt: string }): Promise<GatewayOrder> {
    this.n += 1;
    return { id: `order_tour_${Date.now()}_${this.n}`, amountPaise: input.amountPaise, currency: 'INR', receipt: input.receipt };
  }
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
    return signature === `sig:${orderId}:${paymentId}`;
  }
  verifyWebhookSignature(_raw: Buffer | string, signature: string | undefined) {
    return signature === 'good';
  }
}

describe('tourism marketplace (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let notes: FakeNotifications;
  let tourism: TourismService;
  let pay: TourismPaymentsService;
  let payments: PaymentsService;
  const tag = Math.random().toString(36).slice(2, 8);
  const userIds: string[] = [];
  const staff = { id: '00000000-0000-4000-8000-0000000000aa', email: 'staff@example.com', role: 'SUPER_ADMIN' };

  const start = addDays(todayInIndia(), 10);
  const day = (n: number) => dayKey(addDays(start, n));
  let partnerUserId: string;
  let partnerId: string;

  async function newUser(name: string, role: 'RUNNER' | 'TOURISM_PARTNER' | 'VOLUNTEER' = 'RUNNER') {
    const user = await prisma.user.create({
      data: {
        firstName: name,
        lastName: 'Tester',
        email: `${name.toLowerCase()}-${tag}@example.com`,
        phone: String(Math.floor(6e9 + Math.random() * 3e9)),
        role,
        status: 'ACTIVE',
      },
    });
    userIds.push(user.id);
    return user;
  }

  const roomDto = (extra: Partial<CreateTourismPackageDto> = {}): CreateTourismPackageDto => ({
    kind: 'STAY',
    title: 'Deluxe room near the Stupa',
    summary: 'Air-conditioned double room near the start line.',
    description: 'A quiet double room with breakfast, ten minutes from the Vishwa Shanti Stupa start line.',
    includes: ['Breakfast', ' Breakfast ', 'Race-morning shuttle'],
    mapsUrl: 'https://maps.app.goo.gl/rajgirStupaTest',
    priceInr: 3000,
    runnerDiscountPct: 10,
    capacityPerDay: 2,
    maxGuestsPerUnit: 2,
    durationNights: 0,
    minNights: 1,
    maxNights: 4,
    availableFrom: day(0),
    availableTo: day(6),
    cancellationPolicy: 'Free cancellation until 7 days before arrival; 50% after that.',
    ...extra,
  });

  /** A package that is live on the website. */
  async function livePackage(extra: Partial<CreateTourismPackageDto> = {}) {
    const p = await tourism.createPackage(partnerUserId, roomDto(extra));
    await tourism.submitPackage(partnerUserId, p.id);
    await tourism.reviewPackage(staff, p.id, 'approve');
    return p;
  }

  const booking = (packageId: string, extra: Record<string, unknown> = {}) => ({
    packageId,
    startDate: day(1),
    endDate: day(3),
    units: 1,
    guests: 2,
    guestName: 'Asha Verma',
    guestPhone: '9876543210',
    ...extra,
  });

  /** Partner accepts, guest pays through Checkout. */
  async function acceptAndPay(guestId: string, bookingId: string) {
    await tourism.acceptBooking(partnerUserId, bookingId);
    const order = await pay.createOrder(guestId, bookingId);
    const paymentId = `pay_${order.orderId}`;
    return pay.verify(guestId, { razorpay_order_id: order.orderId, razorpay_payment_id: paymentId, razorpay_signature: `sig:${order.orderId}:${paymentId}` });
  }

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    notes = new FakeNotifications();
    const storage = { configured: false, delete: async () => undefined } as unknown as StorageService;
    tourism = new TourismService(prisma as any, storage, notes.asService());
    const gateway = new FakeGateway();
    pay = new TourismPaymentsService(prisma as any, gateway, notes.asService());
    payments = new PaymentsService(prisma as any, gateway, notes.asService(), pay);

    const partner = await newUser('Host', 'TOURISM_PARTNER');
    partnerUserId = partner.id;
    const profile = await prisma.tourismProfile.create({
      data: { userId: partner.id, businessName: `Stupa View Stay ${tag}`, serviceType: 'Hotel / Resort', location: 'Rajgir', inventoryCapacity: '10 rooms', status: 'pending' },
    });
    partnerId = profile.id;
  });

  after(async () => {
    if (!prisma) return;
    const bookings = await prisma.tourismBooking.findMany({ where: { OR: [{ partnerId }, { userId: { in: userIds } }, { partnerName: { contains: tag } }] }, select: { id: true, reference: true } });
    await prisma.paymentTransaction.deleteMany({ where: { registrationNumber: { in: bookings.map((b) => b.reference) } } });
    await prisma.tourismBooking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } }); // orders cascade
    await prisma.auditLog.deleteMany({ where: { actorEmail: staff.email, targetType: 'TOURISM' } });
    await prisma.paymentEvent.deleteMany({ where: { providerEventId: { startsWith: `evt_${tag}` } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // profiles and packages cascade
    await prisma.$disconnect();
  });

  it('a package goes live only after the partner is approved and staff approve the package', async () => {
    const draft = await tourism.createPackage(partnerUserId, roomDto());
    assert.equal(draft.status, 'DRAFT');
    assert.deepEqual(draft.includes, ['Breakfast', 'Race-morning shuttle']); // trimmed and de-duplicated

    assert.match((await failure(tourism.submitPackage(partnerUserId, draft.id))).message, /must be approved/);
    await prisma.tourismProfile.update({ where: { id: partnerId }, data: { status: 'approved' } });

    const pending = await tourism.submitPackage(partnerUserId, draft.id);
    assert.equal(pending.status, 'PENDING');
    assert.equal((await tourism.listPublicPackages()).some((p) => p.id === draft.id), false);
    assert.ok(notes.admins.some((n) => n.title.includes('to review')));

    assert.match((await failure(tourism.reviewPackage(staff, draft.id, 'reject'))).message, /why/);
    await tourism.reviewPackage(staff, draft.id, 'approve');
    const listed = (await tourism.listPublicPackages()).find((p) => p.id === draft.id);
    assert.ok(listed, 'approved package is public');
    assert.equal(listed!.partner.businessName, `Stupa View Stay ${tag}`);
    assert.equal('capacityPerDay' in listed!, false, 'inventory internals are not public');

    const detail = await tourism.getPublicPackage(draft.id);
    assert.equal(detail.availability[0].remaining, 2);
    assert.ok(detail.cancellationPolicy.includes('Free cancellation'));
  });

  it('requests hold rooms night by night, so the inventory is never oversold', async () => {
    const pkg = await livePackage();
    const a = await newUser('GuestA');
    const b = await newUser('GuestB');

    const first = await tourism.createBooking(a.id, booking(pkg.id, { units: 2, guests: 4 }));
    assert.equal(first.status, 'REQUESTED');
    assert.equal(first.totalInr, 3000 * 2 * 2, 'no runner discount without a paid race registration');
    assert.ok(notes.users.some((n) => n.userId === partnerUserId && n.title.includes(first.reference)));

    const clash = await failure(tourism.createBooking(b.id, booking(pkg.id, { startDate: day(2), endDate: day(4) })));
    assert.equal(clash.status, 409);
    assert.match(clash.message, new RegExp(day(2)));
    // Check-out day of the first booking is free again.
    const after = await tourism.createBooking(b.id, booking(pkg.id, { startDate: day(3), endDate: day(4) }));
    assert.equal(after.status, 'REQUESTED');

    const detail = await tourism.getPublicPackage(pkg.id);
    const left = Object.fromEntries(detail.availability.map((x) => [x.date, x.remaining]));
    assert.deepEqual([left[day(1)], left[day(2)], left[day(3)]], [0, 0, 1]);

    assert.match((await failure(tourism.createBooking(partnerUserId, booking(pkg.id, { startDate: day(5), endDate: day(6) })))).message, /own package/);
  });

  it('two guests racing for the last room: exactly one request wins', async () => {
    const pkg = await livePackage({ capacityPerDay: 1, title: 'Single cottage' });
    const guests = await Promise.all([newUser('RaceOne'), newUser('RaceTwo'), newUser('RaceThree')]);
    const results = await Promise.allSettled(guests.map((g) => tourism.createBooking(g.id, booking(pkg.id))));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await prisma.tourismBooking.count({ where: { packageId: pkg.id } }), 1);
  });

  it('accept -> pay -> confirmed; contact details are shared only when appropriate; payment is booked once', async () => {
    const pkg = await livePackage({ title: 'Family room' });
    const guest = await newUser('Payer');
    const req = await tourism.createBooking(guest.id, booking(pkg.id));

    const before = (await tourism.listPartnerBookings(partnerUserId)).find((x) => x.id === req.id)!;
    assert.equal(before.guestName, 'Asha Verma');
    assert.equal(before.guestPhone, null, 'phone hidden until the partner accepts');

    assert.equal((await failure(pay.createOrder(guest.id, req.id))).status, 400, 'cannot pay before acceptance');
    await tourism.acceptBooking(partnerUserId, req.id, 'See you soon');
    const accepted = (await tourism.listPartnerBookings(partnerUserId)).find((x) => x.id === req.id)!;
    assert.equal(accepted.status, 'AWAITING_PAYMENT');
    assert.equal(accepted.guestPhone, '9876543210');

    const other = await newUser('Stranger');
    assert.equal((await failure(pay.createOrder(other.id, req.id))).status, 404, "someone else's booking");

    const order = await pay.createOrder(guest.id, req.id);
    assert.equal(order.amountPaise, req.totalInr * 100);
    assert.equal((await pay.createOrder(guest.id, req.id)).orderId, order.orderId, 'retry reuses the open order');
    assert.equal((await failure(pay.verify(guest.id, { razorpay_order_id: order.orderId, razorpay_payment_id: 'p', razorpay_signature: 'forged' }))).status, 400);

    const result = await pay.verify(guest.id, { razorpay_order_id: order.orderId, razorpay_payment_id: `pay_${tag}_1`, razorpay_signature: `sig:${order.orderId}:pay_${tag}_1` });
    assert.equal(result.status, 'CONFIRMED');

    // The webhook for the same payment changes nothing (one ledger row, one confirmation).
    const body = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: `pay_${tag}_1`, order_id: order.orderId, method: 'upi' } } } }));
    await payments.handleWebhook(body, 'good', `evt_${tag}_1`);
    assert.equal(await prisma.paymentTransaction.count({ where: { registrationNumber: req.reference } }), 1);

    const mine = (await tourism.listMyBookings(guest.id)).find((x) => x.id === req.id)!;
    assert.equal(mine.status, 'CONFIRMED');
    assert.equal(mine.partnerContact?.phone !== undefined, true, 'guest sees the partner contact once paid');
    assert.equal(mine.payment?.status, 'PAID');
  });

  it('a payment after the deadline still counts if the room is free, and is refunded if it was given away', async () => {
    const pkg = await livePackage({ capacityPerDay: 1, title: 'Late payer room' });
    const slow = await newUser('Slow');
    const fast = await newUser('Fast');

    const slowReq = await tourism.createBooking(slow.id, booking(pkg.id));
    await tourism.acceptBooking(partnerUserId, slowReq.id);
    const order = await pay.createOrder(slow.id, slowReq.id);
    // The guest misses the payment deadline; the room becomes free and someone else books and pays for it.
    await prisma.tourismBooking.update({ where: { id: slowReq.id }, data: { payBy: new Date(Date.now() - 60_000) } });
    await tourism.expireStale();
    const fastReq = await tourism.createBooking(fast.id, booking(pkg.id));
    assert.equal((await acceptAndPay(fast.id, fastReq.id)).status, 'CONFIRMED');

    // The slow payment finally arrives (webhook): money is kept on record and flagged for refund.
    const late = await pay.verify(slow.id, { razorpay_order_id: order.orderId, razorpay_payment_id: `pay_${tag}_late`, razorpay_signature: `sig:${order.orderId}:pay_${tag}_late` });
    assert.equal(late.status, 'REFUND_DUE');
    const slowAfter = await prisma.tourismBooking.findUniqueOrThrow({ where: { id: slowReq.id } });
    assert.equal(slowAfter.status, 'EXPIRED');
    assert.equal(slowAfter.refundStatus, 'DUE');
    assert.ok(notes.admins.some((n) => n.title.includes(slowReq.reference)));

    await tourism.markRefunded(staff, slowReq.id, { reference: 'rfnd_test_1' });
    assert.equal((await prisma.tourismBooking.findUniqueOrThrow({ where: { id: slowReq.id } })).refundStatus, 'REFUNDED');
    assert.equal((await prisma.paymentTransaction.findFirstOrThrow({ where: { referenceCode: `pay_${tag}_late` } })).status, 'REFUNDED');
    assert.equal((await failure(tourism.markRefunded(staff, slowReq.id, { reference: 'again' }))).status, 400);
  });

  it('cancellations: guest before arrival (refund due), partner (full refund), declines and staff', async () => {
    const pkg = await livePackage({ title: 'Cancellation room' });
    const g1 = await newUser('Canceller');
    const g2 = await newUser('Declined');

    const paid = await tourism.createBooking(g1.id, booking(pkg.id));
    await acceptAndPay(g1.id, paid.id);
    const res = await tourism.cancelMyBooking(g1.id, paid.id, 'Plans changed');
    assert.equal(res.refundDue, true);
    const row = await prisma.tourismBooking.findUniqueOrThrow({ where: { id: paid.id }, include: { orders: true } });
    assert.deepEqual([row.status, row.cancelledBy, row.refundStatus, row.orders[0].status], ['CANCELLED', 'GUEST', 'DUE', 'REFUND_DUE']);
    assert.equal((await failure(tourism.cancelMyBooking(g1.id, paid.id))).status, 400, 'already closed');

    const req = await tourism.createBooking(g2.id, booking(pkg.id));
    assert.equal((await failure(tourism.declineBooking(partnerUserId, req.id, ''))).status, 400);
    await tourism.declineBooking(partnerUserId, req.id, 'Fully booked for a wedding');
    assert.equal((await prisma.tourismBooking.findUniqueOrThrow({ where: { id: req.id } })).status, 'DECLINED');

    const paid2 = await tourism.createBooking(g2.id, booking(pkg.id, { startDate: day(4), endDate: day(5) }));
    await acceptAndPay(g2.id, paid2.id);
    assert.equal((await failure(tourism.markArrival(partnerUserId, paid2.id, 'CHECKED_IN'))).status, 400, 'not before the start date');
    await tourism.partnerCancelBooking(partnerUserId, paid2.id, 'Water leak in the room');
    assert.equal((await prisma.tourismBooking.findUniqueOrThrow({ where: { id: paid2.id } })).refundStatus, 'DUE');

    const g3 = await newUser('StaffCancel');
    const open = await tourism.createBooking(g3.id, booking(pkg.id, { startDate: day(5), endDate: day(6) }));
    const staffRes = await tourism.adminCancelBooking(staff, open.id, 'Duplicate request');
    assert.equal(staffRes.refundDue, false);
    assert.ok(await prisma.auditLog.findFirst({ where: { targetId: open.id, action: 'TOURISM_BOOKING_CANCELLED' } }));
  });

  it('editing a live package: capacity alone stays live, a price change goes back to review', async () => {
    const pkg = await livePackage({ title: 'Edit me' });
    assert.equal((await tourism.updatePackage(partnerUserId, pkg.id, { capacityPerDay: 5 })).status, 'APPROVED');
    const repriced = await tourism.updatePackage(partnerUserId, pkg.id, { priceInr: 4200 });
    assert.equal(repriced.status, 'PENDING');
    assert.equal((await tourism.listPublicPackages()).some((p) => p.id === pkg.id), false);
    assert.equal((await failure(tourism.updatePackage(partnerUserId, pkg.id, { availableFrom: day(6), availableTo: day(1) }))).status, 400);

    const guest = await newUser('Booker');
    await tourism.reviewPackage(staff, pkg.id, 'approve');
    await tourism.createBooking(guest.id, booking(pkg.id));
    assert.equal((await failure(tourism.deletePackage(partnerUserId, pkg.id))).status, 409, 'packages with bookings are withdrawn, not deleted');
    assert.equal((await tourism.withdrawPackage(partnerUserId, pkg.id)).status, 'DRAFT');
  });

  it('deleting a guest account cancels their bookings and keeps paid ones for refund', async () => {
    const pkg = await livePackage({ title: 'Deletion room' });
    const guest = await newUser('Leaver');
    const open = await tourism.createBooking(guest.id, booking(pkg.id));
    const paid = await tourism.createBooking(guest.id, booking(pkg.id, { startDate: day(4), endDate: day(5) }));
    await acceptAndPay(guest.id, paid.id);

    const refunds = await prisma.$transaction(async (tx) => {
      const n = await cancelTourismBookingsForDeletedAccount(tx, guest.id);
      await tx.user.delete({ where: { id: guest.id } });
      return n;
    });
    assert.equal(refunds, 1);
    const rows = await prisma.tourismBooking.findMany({ where: { id: { in: [open.id, paid.id] } }, orderBy: { startDate: 'asc' } });
    assert.deepEqual(rows.map((r) => [r.status, r.userId, r.refundStatus]), [
      ['CANCELLED', null, null],
      ['CANCELLED', null, 'DUE'],
    ]);
  });
});
