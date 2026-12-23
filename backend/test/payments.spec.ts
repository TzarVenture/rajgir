import { after, before, beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'crypto';
import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentGateway, type GatewayOrder } from '../src/modules/payments/payment.gateway';
import { PaymentsController } from '../src/modules/payments/payments.controller';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { TourismPaymentsService } from '../src/modules/payments/tourism-payments.service';
import { SponsorPaymentsService } from '../src/modules/payments/sponsor-payments.service';
import { RazorpayGateway } from '../src/modules/payments/razorpay.gateway';
import { gstShareOfInclusive, isPaid } from '../src/common/constants/payments';
import { call, startTestApp, type TestApp } from './support/app';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Payments, part 1: PaymentsService rules against a tiny in-memory Prisma stand-in and a fake gateway
 * (no network, no database). Part 2: the HTTP layer (guards, roles, raw-body webhook) through the real controller.
 */

class FakeGateway extends PaymentGateway {
  configured = true;
  createdOrders: GatewayOrder[] = [];
  isConfigured() {
    return this.configured;
  }
  keyId() {
    return 'rzp_test_fake';
  }
  async createOrder(input: { amountPaise: number; receipt: string }): Promise<GatewayOrder> {
    const order = { id: `order_${this.createdOrders.length + 1}`, amountPaise: input.amountPaise, currency: 'INR', receipt: input.receipt };
    this.createdOrders.push(order);
    return order;
  }
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
    return signature === `sig:${orderId}:${paymentId}`;
  }
  verifyWebhookSignature(_raw: Buffer | string, signature: string | undefined) {
    return signature === 'good';
  }
}

interface Reg {
  id: string;
  userId: string;
  registrationNumber: string;
  /** Category relation (race_categories), as Prisma returns it with include. */
  raceCategoryId: string;
  raceCategory: { distance: string };
  netAmount: number;
  paymentStatus: string;
  paidAt: Date | null;
  user: { firstName: string; lastName: string; email: string; phone: string | null };
}
interface Order {
  id: string;
  registrationId: string;
  providerOrderId: string;
  receipt: string;
  amountPaise: number;
  currency: string;
  status: string;
  providerPaymentId: string | null;
  method: string | null;
  failureReason: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

/** Implements only the Prisma calls PaymentsService makes. */
class FakePayPrisma {
  regs: Reg[] = [];
  orders: Order[] = [];
  events: Array<{ id: string; providerEventId: string; type: string; payload: unknown; processedAt: Date | null }> = [];
  transactions: Array<Record<string, unknown>> = [];

  addRegistration(userId: string, netAmount = 999): Reg {
    const reg: Reg = {
      id: randomUUID(),
      userId,
      registrationNumber: `RJG-2027-10K-${1000 + this.regs.length}`,
      raceCategoryId: 'cat-10k',
      raceCategory: { distance: '10 KM' },
      netAmount,
      paymentStatus: 'PENDING',
      paidAt: null,
      user: { firstName: 'Asha', lastName: 'Runner', email: `${userId}@example.com`, phone: '9876543210' },
    };
    this.regs.push(reg);
    return reg;
  }

  private match(where: Record<string, unknown>, row: Record<string, unknown>) {
    return Object.entries(where).every(([key, cond]) => {
      if (cond && typeof cond === 'object' && 'not' in (cond as object)) return row[key] !== (cond as { not: unknown }).not;
      return row[key] === cond;
    });
  }

  runnerRegistration = {
    /** Newest first, like `orderBy: { createdAt: 'desc' }` (rows are added in time order). */
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      [...this.regs].reverse().find((r) => this.match(where, r as unknown as Record<string, unknown>)) ?? null,
    findUnique: async ({ where }: { where: { userId?: string; id?: string } }) =>
      this.regs.find((r) => (where.userId ? r.userId === where.userId : r.id === where.id)) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Partial<Reg> }) => {
      const reg = this.regs.find((r) => r.id === where.id)!;
      Object.assign(reg, data);
      return reg;
    },
  };

  paymentOrder = {
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      [...this.orders].reverse().find((o) => this.match(where, o as unknown as Record<string, unknown>)) ?? null,
    create: async ({ data }: { data: Partial<Order> & { registrationId: string; providerOrderId: string; receipt: string; amountPaise: number } }) => {
      const order: Order = {
        id: randomUUID(),
        currency: 'INR',
        status: 'CREATED',
        providerPaymentId: null,
        method: null,
        failureReason: null,
        paidAt: null,
        createdAt: new Date(),
        ...data,
      };
      this.orders.push(order);
      return order;
    },
    findUnique: async ({ where }: { where: { providerOrderId: string } }) => {
      const order = this.orders.find((o) => o.providerOrderId === where.providerOrderId);
      if (!order) return null;
      return { ...order, registration: this.regs.find((r) => r.id === order.registrationId)! };
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Order> }) => {
      const hit = this.orders.filter((o) => this.match(where, o as unknown as Record<string, unknown>));
      hit.forEach((o) => Object.assign(o, data));
      return { count: hit.length };
    },
  };

  paymentEvent = {
    create: async ({ data }: { data: { providerEventId: string; type: string; payload: unknown } }) => {
      if (this.events.some((e) => e.providerEventId === data.providerEventId)) {
        throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
      }
      const row = { id: randomUUID(), processedAt: null, ...data };
      this.events.push(row);
      return { id: row.id };
    },
    findUnique: async ({ where }: { where: { providerEventId: string } }) => this.events.find((e) => e.providerEventId === where.providerEventId) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: { processedAt: Date } }) => {
      const e = this.events.find((x) => x.id === where.id)!;
      Object.assign(e, data);
      return e;
    },
  };

  /** Late-entry passes consumed when a payment confirms. */
  appealUpdates: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];
  runnerLateAppeal = {
    updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      this.appealUpdates.push(args);
      return { count: 0 };
    },
  };

  paymentTransaction = {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      this.transactions.push(data);
      return data;
    },
  };

  /** Runner tests have no stall orders; the payment.failed webhook still looks one up (stall flows: vendor-stalls.spec.ts). */
  vendorStallOrder = {
    findUnique: async () => null,
  };

  async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

const sign = (orderId: string, paymentId: string) => `sig:${orderId}:${paymentId}`;
const payload = (event: string, orderId: string, paymentId: string, extra: Record<string, unknown> = {}) =>
  Buffer.from(JSON.stringify({ event, payload: { payment: { entity: { id: paymentId, order_id: orderId, method: 'upi', ...extra } } } }));

describe('PaymentsService', () => {
  let prisma: FakePayPrisma;
  let gateway: FakeGateway;
  let service: PaymentsService;
  let reg: Reg;

  beforeEach(() => {
    prisma = new FakePayPrisma();
    gateway = new FakeGateway();
    service = new PaymentsService(prisma as unknown as PrismaService, gateway, new FakeNotifications().asService());
    reg = prisma.addRegistration('user-1', 999);
  });

  describe('createRunnerOrder', () => {
    it('answers 503 when the gateway is not configured', async () => {
      gateway.configured = false;
      await assert.rejects(() => service.createRunnerOrder('user-1'), ServiceUnavailableException);
    });

    it('needs a registration of your own', async () => {
      await assert.rejects(() => service.createRunnerOrder('someone-else'), NotFoundException);
    });

    it('charges the stored net amount in paise and returns the public key id', async () => {
      const order = await service.createRunnerOrder('user-1');
      assert.equal(order.amountPaise, 99_900);
      assert.equal(order.currency, 'INR');
      assert.equal(order.keyId, 'rzp_test_fake');
      assert.equal(order.registrationNumber, reg.registrationNumber);
      assert.equal(order.prefill.email, 'user-1@example.com');
      assert.equal(prisma.orders.length, 1);
      assert.equal(gateway.createdOrders[0].amountPaise, 99_900);
    });

    it('reuses the open order on retry instead of creating a new one', async () => {
      const first = await service.createRunnerOrder('user-1');
      const second = await service.createRunnerOrder('user-1');
      assert.equal(second.orderId, first.orderId);
      assert.equal(gateway.createdOrders.length, 1);
    });

    it('refuses an already paid registration', async () => {
      reg.paymentStatus = 'CONFIRMED';
      await assert.rejects(() => service.createRunnerOrder('user-1'), ConflictException);
    });
  });

  describe('verifyRunnerPayment', () => {
    it('rejects a wrong signature and leaves the registration pending', async () => {
      const order = await service.createRunnerOrder('user-1');
      await assert.rejects(
        () => service.verifyRunnerPayment('user-1', { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'forged' }),
        BadRequestException,
      );
      assert.equal(reg.paymentStatus, 'PENDING');
      assert.equal(prisma.transactions.length, 0);
    });

    it('does not reveal or touch another runner\'s order', async () => {
      const order = await service.createRunnerOrder('user-1');
      await assert.rejects(
        () => service.verifyRunnerPayment('user-2', { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: sign(order.orderId, 'pay_1') }),
        NotFoundException,
      );
      assert.equal(reg.paymentStatus, 'PENDING');
    });

    it('confirms the registration and records one ledger row with the GST share', async () => {
      const order = await service.createRunnerOrder('user-1');
      const res = await service.verifyRunnerPayment('user-1', {
        razorpay_order_id: order.orderId,
        razorpay_payment_id: 'pay_1',
        razorpay_signature: sign(order.orderId, 'pay_1'),
      });
      assert.equal(res.paymentStatus, 'CONFIRMED');
      assert.equal(reg.paymentStatus, 'CONFIRMED');
      assert.ok(reg.paidAt instanceof Date);
      assert.equal(prisma.transactions.length, 1);
      assert.equal(prisma.transactions[0].amount, 999);
      assert.equal(prisma.transactions[0].gstAmount, gstShareOfInclusive(999));
      assert.equal(prisma.transactions[0].status, 'CAPTURED');
      assert.equal(prisma.transactions[0].referenceCode, 'pay_1');
      assert.equal(prisma.orders[0].status, 'PAID');
    });

    it('is idempotent: verifying twice still gives one ledger row', async () => {
      const order = await service.createRunnerOrder('user-1');
      const dto = { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: sign(order.orderId, 'pay_1') };
      await service.verifyRunnerPayment('user-1', dto);
      await service.verifyRunnerPayment('user-1', dto);
      assert.equal(prisma.transactions.length, 1);
    });
  });

  describe('handleWebhook', () => {
    it('rejects a bad signature or a missing body', async () => {
      await assert.rejects(() => service.handleWebhook(payload('payment.captured', 'o', 'p'), 'forged', 'evt_1'), BadRequestException);
      await assert.rejects(() => service.handleWebhook(undefined, 'good', 'evt_1'), BadRequestException);
      assert.equal(prisma.events.length, 0);
    });

    it('payment.captured confirms the registration', async () => {
      const order = await service.createRunnerOrder('user-1');
      const res = await service.handleWebhook(payload('payment.captured', order.orderId, 'pay_9'), 'good', 'evt_1');
      assert.deepEqual(res, { received: true });
      assert.equal(reg.paymentStatus, 'CONFIRMED');
      assert.equal(prisma.transactions.length, 1);
      assert.ok(prisma.events[0].processedAt);
    });

    it('a redelivered event (same id) changes nothing', async () => {
      const order = await service.createRunnerOrder('user-1');
      const body = payload('payment.captured', order.orderId, 'pay_9');
      await service.handleWebhook(body, 'good', 'evt_1');
      await service.handleWebhook(body, 'good', 'evt_1');
      assert.equal(prisma.transactions.length, 1);
      assert.equal(prisma.events.length, 1);
    });

    it('webhook then browser verify (and the other way round) give one confirmation', async () => {
      const order = await service.createRunnerOrder('user-1');
      await service.handleWebhook(payload('order.paid', order.orderId, 'pay_1'), 'good', 'evt_1');
      await service.verifyRunnerPayment('user-1', { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: sign(order.orderId, 'pay_1') });
      assert.equal(prisma.transactions.length, 1);

      const reg2 = prisma.addRegistration('user-2', 499);
      const order2 = await service.createRunnerOrder('user-2');
      await service.verifyRunnerPayment('user-2', { razorpay_order_id: order2.orderId, razorpay_payment_id: 'pay_2', razorpay_signature: sign(order2.orderId, 'pay_2') });
      await service.handleWebhook(payload('payment.captured', order2.orderId, 'pay_2'), 'good', 'evt_2');
      assert.equal(prisma.transactions.length, 2);
      assert.equal(reg2.paymentStatus, 'CONFIRMED');
    });

    it('payment.failed keeps the registration pending and records the reason', async () => {
      const order = await service.createRunnerOrder('user-1');
      await service.handleWebhook(payload('payment.failed', order.orderId, 'pay_f', { error_description: 'Card declined' }), 'good', 'evt_f');
      assert.equal(reg.paymentStatus, 'PENDING');
      assert.equal(prisma.orders[0].failureReason, 'Card declined');
      assert.equal(prisma.orders[0].status, 'CREATED');
      // the runner can retry on the same order
      const again = await service.createRunnerOrder('user-1');
      assert.equal(again.orderId, order.orderId);
    });

    it('ignores an order it never created and unrelated events', async () => {
      assert.deepEqual(await service.handleWebhook(payload('payment.captured', 'order_unknown', 'pay_x'), 'good', 'evt_u'), { received: true });
      assert.deepEqual(await service.handleWebhook(Buffer.from(JSON.stringify({ event: 'refund.created' })), 'good', 'evt_r'), { received: true });
      assert.equal(prisma.transactions.length, 0);
    });
  });
});

describe('payment helpers', () => {
  it('GST share of a GST-inclusive price', () => {
    assert.equal(gstShareOfInclusive(118), 18);
    assert.equal(gstShareOfInclusive(999), 152);
  });
  it('only CONFIRMED counts as paid', () => {
    assert.equal(isPaid('CONFIRMED'), true);
    for (const v of ['PENDING', null, undefined, 'confirmed', '']) assert.equal(isPaid(v as string | null | undefined), false);
  });
});

describe('RazorpayGateway signatures', () => {
  const gateway = new RazorpayGateway();
  const saved = { ...process.env };
  before(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_abc';
    process.env.RAZORPAY_KEY_SECRET = 'key-secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'hook-secret';
  });
  after(() => {
    process.env.RAZORPAY_KEY_ID = saved.RAZORPAY_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = saved.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = saved.RAZORPAY_WEBHOOK_SECRET;
  });

  it('checks the Checkout signature (order_id|payment_id, key secret)', () => {
    const good = createHmac('sha256', 'key-secret').update('order_1|pay_1').digest('hex');
    assert.equal(gateway.verifyPaymentSignature('order_1', 'pay_1', good), true);
    assert.equal(gateway.verifyPaymentSignature('order_1', 'pay_2', good), false);
    assert.equal(gateway.verifyPaymentSignature('order_2', 'pay_1', good), false);
    assert.equal(gateway.verifyPaymentSignature('order_1', 'pay_1', good.slice(0, -1)), false);
    assert.equal(gateway.verifyPaymentSignature('order_1', 'pay_1', ''), false);
  });

  it('checks the webhook signature over the exact raw body', () => {
    const raw = Buffer.from('{ "event":  "payment.captured" }'); // odd spacing must survive
    const good = createHmac('sha256', 'hook-secret').update(raw).digest('hex');
    assert.equal(gateway.verifyWebhookSignature(raw, good), true);
    assert.equal(gateway.verifyWebhookSignature(Buffer.from('{"event":"payment.captured"}'), good), false);
    assert.equal(gateway.verifyWebhookSignature(raw, undefined), false);
  });

  it('reports not configured without keys', () => {
    const id = process.env.RAZORPAY_KEY_ID;
    process.env.RAZORPAY_KEY_ID = '';
    assert.equal(gateway.isConfigured(), false);
    process.env.RAZORPAY_KEY_ID = id;
    assert.equal(gateway.isConfigured(), true);
  });
});

describe('payments HTTP layer', () => {
  const seen: Array<{ method: string; args: unknown[] }> = [];
  const recorder = {
    createRunnerOrder: async (...args: unknown[]) => (seen.push({ method: 'createRunnerOrder', args }), { orderId: 'order_1' }),
    verifyRunnerPayment: async (...args: unknown[]) => (seen.push({ method: 'verifyRunnerPayment', args }), { paymentStatus: 'CONFIRMED' }),
    handleWebhook: async (...args: unknown[]) => (seen.push({ method: 'handleWebhook', args }), { received: true }),
  };
  const tourismRecorder = {
    createOrder: async (...args: unknown[]) => (seen.push({ method: 'createTourismOrder', args }), { orderId: 'order_t1' }),
    verify: async (...args: unknown[]) => (seen.push({ method: 'verifyTourism', args }), { status: 'CONFIRMED' }),
  };
  const sponsorRecorder = {
    createOrder: async (...args: unknown[]) => (seen.push({ method: 'createSponsorOrder', args }), { orderId: 'order_s1' }),
    verify: async (...args: unknown[]) => (seen.push({ method: 'verifySponsor', args }), { status: 'PAID' }),
  };
  let app: TestApp;
  const tokens: Record<string, string> = {};

  async function signIn(email: string, role: string | null) {
    const auth = app.supabase.addAuthUser(email, 'correct-horse');
    app.prisma.addUser({ email, supabaseAuthId: auth.id, role, status: 'ACTIVE', phone: null });
    const res = await call(app, 'POST', '/auth/login', { body: { identifier: email, password: 'correct-horse' } });
    assert.equal(res.status, 200, `login ${email}`);
    return res.body.session.accessToken as string;
  }

  before(async () => {
    app = await startTestApp({
      controllers: [PaymentsController],
      providers: [
        { provide: PaymentsService, useValue: recorder },
        { provide: TourismPaymentsService, useValue: tourismRecorder },
        { provide: SponsorPaymentsService, useValue: sponsorRecorder },
      ],
    });
    tokens.runner = await signIn('runner@example.com', 'RUNNER');
    tokens.volunteer = await signIn('vol@example.com', 'VOLUNTEER');
  });
  after(async () => {
    await app.close();
  });
  beforeEach(() => {
    seen.length = 0;
  });

  it('runner order and verify need a session', async () => {
    assert.equal((await call(app, 'POST', '/payments/runner/order')).status, 401);
    assert.equal((await call(app, 'POST', '/payments/runner/verify', { body: {} })).status, 401);
    assert.equal(seen.length, 0);
  });

  it('only runners may create an order or verify a payment', async () => {
    assert.equal((await call(app, 'POST', '/payments/runner/order', { token: tokens.volunteer })).status, 403);
    assert.equal((await call(app, 'POST', '/payments/runner/verify', { token: tokens.volunteer, body: { razorpay_order_id: 'o', razorpay_payment_id: 'p', razorpay_signature: 's' } })).status, 403);
    assert.equal(seen.length, 0);
    assert.equal((await call(app, 'POST', '/payments/runner/order', { token: tokens.runner })).status, 200);
    assert.equal(seen[0].method, 'createRunnerOrder');
  });

  it('only sponsors may pay a sponsor payment request, with a valid request id', async () => {
    const body = { paymentId: '00000000-0000-4000-8000-000000000002' };
    assert.equal((await call(app, 'POST', '/payments/sponsor/order', { body })).status, 401);
    assert.equal((await call(app, 'POST', '/payments/sponsor/order', { token: tokens.runner, body })).status, 403);
    assert.equal((await call(app, 'POST', '/payments/sponsor/verify', { token: tokens.runner, body: { razorpay_order_id: 'o', razorpay_payment_id: 'p', razorpay_signature: 's' } })).status, 403);
    tokens.sponsor ??= await signIn('brand@example.com', 'SPONSOR');
    assert.equal((await call(app, 'POST', '/payments/sponsor/order', { token: tokens.sponsor, body: { paymentId: 'nope' } })).status, 400);
    assert.equal((await call(app, 'POST', '/payments/sponsor/order', { token: tokens.sponsor, body: { paymentId: body.paymentId, amountInr: 1 } })).status, 400);
    assert.equal(seen.length, 0);
    assert.equal((await call(app, 'POST', '/payments/sponsor/order', { token: tokens.sponsor, body })).status, 200);
    assert.equal(seen[0].method, 'createSponsorOrder');
    assert.equal(seen[0].args[1], body.paymentId);
  });

  it('tourism booking payments need a session (any role) and a valid booking id', async () => {
    assert.equal((await call(app, 'POST', '/payments/tourism/order', { body: { bookingId: '00000000-0000-4000-8000-000000000001' } })).status, 401);
    assert.equal((await call(app, 'POST', '/payments/tourism/order', { token: tokens.volunteer, body: { bookingId: 'not-a-uuid' } })).status, 400);
    assert.equal(seen.length, 0);
    const ok = await call(app, 'POST', '/payments/tourism/order', { token: tokens.volunteer, body: { bookingId: '00000000-0000-4000-8000-000000000001' } });
    assert.equal(ok.status, 200);
    assert.equal(seen[0].method, 'createTourismOrder');
    assert.equal(seen[0].args[1], '00000000-0000-4000-8000-000000000001');
  });

  it('verify validates its body (missing or unknown fields are rejected)', async () => {
    assert.equal((await call(app, 'POST', '/payments/runner/verify', { token: tokens.runner, body: { razorpay_order_id: 'o' } })).status, 400);
    assert.equal(
      (await call(app, 'POST', '/payments/runner/verify', { token: tokens.runner, body: { razorpay_order_id: 'o', razorpay_payment_id: 'p', razorpay_signature: 's', amount: 1 } })).status,
      400,
    );
    assert.equal(seen.length, 0);
  });

  it('the webhook works without a session and receives the exact raw bytes and headers', async () => {
    const raw = '{ "event":  "payment.captured",\n "payload": {} }'; // unusual spacing on purpose
    const res = await fetch(`${app.url}/payments/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'sig-123', 'x-razorpay-event-id': 'evt_77' },
      body: raw,
    });
    assert.equal(res.status, 200);
    assert.equal(seen.length, 1);
    const [rawBody, signature, eventId] = seen[0].args as [Buffer, string, string];
    assert.equal(rawBody.toString('utf8'), raw);
    assert.equal(signature, 'sig-123');
    assert.equal(eventId, 'evt_77');
  });
});
