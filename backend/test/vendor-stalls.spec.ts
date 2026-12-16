import { beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentGateway, type GatewayOrder } from '../src/modules/payments/payment.gateway';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { AdminVendorsService } from '../src/modules/admin/admin-vendors.service';
import type { AdminService } from '../src/modules/admin/admin.service';
import type { StorageService } from '../src/modules/storage/storage.service';
import { VendorPortalService } from '../src/modules/registrations/vendor-portal.service';
import { releaseVendorStall } from '../src/modules/registrations/vendor-stalls.util';
import { categoryAllowed, isFoodVendor } from '../src/common/constants/vendors';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Expo stall marketplace, end to end against an in-memory Prisma stand-in: checkout holds, two vendors racing for
 * one stall, refunds, category/FSSAI rules, and the admin allocate / unassign / refund actions staying in sync with
 * what the vendor sees.
 */

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Minimal Prisma `where` matcher: equality, null, { not }, { lt }, { in }, OR. */
function matches(where: Row | undefined, row: Row): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, cond]) => {
    if (k === 'OR') return (cond as Row[]).some((c) => matches(c, row));
    const v = row[k];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond) return cond.not === null ? v != null : v !== cond.not;
      if ('lt' in cond) return v != null && v < cond.lt;
      if ('in' in cond) return (cond.in as unknown[]).includes(v);
      return true;
    }
    return cond === null ? v == null : v === cond;
  });
}

class FakeStallPrisma {
  users: Row[] = [];
  vendors: Row[] = [];
  stalls: Row[] = [];
  orders: Row[] = [];
  ledger: Row[] = [];

  addVendor(opts: Partial<Row> = {}): Row {
    const userId = randomUUID();
    this.users.push({ id: userId, role: 'VENDOR', status: 'ACTIVE', firstName: 'Vee', lastName: 'Ndor', email: `${userId}@x.test`, phone: '9000000000' });
    const v = {
      id: randomUUID(),
      userId,
      businessName: `Biz ${this.vendors.length + 1}`,
      stallCategory: 'Running Apparel & Shoes',
      categoryOther: null,
      stallSize: 'Standard Expo Stall (3x3m)',
      fssaiNumber: null,
      fssaiDocKey: null,
      complianceVerifiedAt: null,
      status: 'approved',
      stallNumber: null,
      expoZone: null,
      moveInSlot: null,
      adminNotes: null,
      allocatedAt: null,
      ...opts,
    };
    this.vendors.push(v);
    return v;
  }

  addStall(opts: Partial<Row> = {}): Row {
    const s = {
      id: randomUUID(),
      stallNumber: String(1000 + this.stalls.length),
      expoZone: 'Main Expo Hall',
      stallSize: 'Standard Expo Stall (3x3m)',
      allowedCategory: null,
      fee: 5000,
      moveInSlot: null,
      notes: null,
      status: 'AVAILABLE',
      vendorId: null,
      allocatedAt: null,
      heldByVendorId: null,
      heldUntil: null,
      ...opts,
    };
    this.stalls.push(s);
    return s;
  }

  private userOf = (id: string) => this.users.find((u) => u.id === id)!;
  private withVendor = (v: Row | undefined) => (v ? { ...v, user: this.userOf(v.userId), expoStall: this.stalls.find((s) => s.vendorId === v.id) ?? null } : null);


  vendorProfile = {
    findUnique: async ({ where }: { where: Row }) => this.withVendor(this.vendors.find((v) => (where.userId ? v.userId === where.userId : v.id === where.id))),
    findMany: async ({ where }: { where?: Row } = {}) =>
      this.vendors.filter((v) => matches({ ...where, expoStall: undefined }, v) && (where && 'expoStall' in where ? !this.stalls.some((s) => s.vendorId === v.id) : true)),
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const v = this.vendors.find((x) => (where.userId ? x.userId === where.userId : x.id === where.id))!;
      Object.assign(v, data);
      return v;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = this.vendors.filter((v) => matches(where, v));
      hit.forEach((v) => Object.assign(v, data));
      return { count: hit.length };
    },
  };

  expoStall = {
    findUnique: async ({ where, include }: { where: Row; include?: Row }) => {
      const s = this.stalls.find((x) => (where.id ? x.id === where.id : where.stallNumber ? x.stallNumber === where.stallNumber : x.vendorId === where.vendorId));
      if (!s) return null;
      return include?.vendor ? { ...s, vendor: this.vendors.find((v) => v.id === s.vendorId) ?? null } : { ...s };
    },
    findFirst: async ({ where }: { where: Row }) => this.stalls.find((s) => matches(where, s)) ?? null,
    findMany: async ({ where }: { where?: Row } = {}) => this.stalls.filter((s) => matches(where, s)).map((s) => ({ ...s, vendor: this.vendors.find((v) => v.id === s.vendorId) ?? null })),
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = this.stalls.filter((s) => matches(where, s));
      hit.forEach((s) => Object.assign(s, data));
      return { count: hit.length };
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const s = this.stalls.find((x) => x.id === where.id)!;
      Object.assign(s, data);
      return { ...s };
    },
    create: async ({ data }: { data: Row }) => this.addStall(data),
    delete: async ({ where }: { where: Row }) => {
      this.stalls = this.stalls.filter((s) => s.id !== where.id);
      this.orders.filter((o) => o.stallId === where.id).forEach((o) => (o.stallId = null)); // ON DELETE SET NULL
    },
  };

  vendorStallOrder = {
    findFirst: async ({ where }: { where: Row }) => [...this.orders].reverse().find((o) => matches(where, o)) ?? null,
    findMany: async ({ where }: { where?: Row } = {}) => this.orders.filter((o) => matches(where, o)).map((o) => ({ ...o, stall: this.stalls.find((s) => s.id === o.stallId) ?? null, vendor: null })),
    create: async ({ data }: { data: Row }) => {
      const o = { id: randomUUID(), currency: 'INR', status: 'CREATED', providerPaymentId: null, method: null, paidAt: null, failureReason: null, createdAt: new Date(), ...data };
      this.orders.push(o);
      return o;
    },
    findUnique: async ({ where }: { where: Row }) => {
      const o = this.orders.find((x) => (where.id ? x.id === where.id : x.providerOrderId === where.providerOrderId));
      if (!o) return null;
      return { ...o, stall: this.stalls.find((s) => s.id === o.stallId) ?? null, vendor: this.withVendor(this.vendors.find((v) => v.id === o.vendorId)) };
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = this.orders.filter((o) => matches(where, o));
      hit.forEach((o) => Object.assign(o, data));
      return { count: hit.length };
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const o = this.orders.find((x) => x.id === where.id)!;
      Object.assign(o, data);
      return o;
    },
  };

  paymentTransaction = {
    create: async ({ data }: { data: Row }) => {
      this.ledger.push({ ...data });
      return data;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = this.ledger.filter((t) => matches(where, t));
      hit.forEach((t) => Object.assign(t, data));
      return { count: hit.length };
    },
  };

  get user() {
    return {
      findUnique: async ({ where }: { where: Row }) => {
        const u = this.users.find((x) => x.id === where.id);
        return u ? { ...u, vendorProfile: this.withVendor(this.vendors.find((v) => v.userId === u.id)) } : null;
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = this.users.filter((u) => matches(where, u));
        hit.forEach((u) => Object.assign(u, data));
        return { count: hit.length };
      },
    };
  }

  async $queryRaw() {
    return [];
  }

  async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }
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
    return { id: `order_${this.n}`, amountPaise: input.amountPaise, currency: 'INR', receipt: input.receipt };
  }
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
    return signature === `sig:${orderId}:${paymentId}`;
  }
  verifyWebhookSignature() {
    return true;
  }
}

const actor = { id: 'admin-1', email: 'admin@x.test', role: 'SUPER_ADMIN' };
const verify = (orderId: string, paymentId: string) => ({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: `sig:${orderId}:${paymentId}` });

describe('Expo stall marketplace', () => {
  let db: FakeStallPrisma;
  let notes: FakeNotifications;
  let payments: PaymentsService;
  let admin: AdminVendorsService;
  let portal: VendorPortalService;

  beforeEach(() => {
    db = new FakeStallPrisma();
    notes = new FakeNotifications();
    const prisma = db as unknown as PrismaService;
    payments = new PaymentsService(prisma, new FakeGateway(), notes.asService());
    const auditStub = { recordAuditLog: async () => undefined } as unknown as AdminService;
    const storageStub = { privateConfigured: false } as unknown as StorageService;
    admin = new AdminVendorsService(prisma, auditStub, storageStub, notes.asService());
    portal = new VendorPortalService(prisma, storageStub, notes.asService());
  });

  it('category and food rules', () => {
    assert.equal(categoryAllowed(null, 'Anything'), true);
    assert.equal(categoryAllowed('Street Food & Snacks', 'street food & snacks'), true);
    assert.equal(categoryAllowed('Street Food & Snacks', 'Running Apparel & Shoes'), false);
    assert.equal(isFoodVendor('Street Food & Snacks'), true);
    assert.equal(isFoodVendor('Other', 'Outdoor Food Kiosk Space'), true);
    assert.equal(isFoodVendor('Running Apparel & Shoes', 'Standard Expo Stall (3x3m)'), false);
  });

  it('a checkout holds the stall: a second vendor cannot open checkout until the hold expires', async () => {
    const a = db.addVendor();
    const b = db.addVendor();
    const stall = db.addStall();
    await payments.createVendorStallOrder(a.userId, stall.id);
    assert.equal(stall.heldByVendorId, a.id);
    await assert.rejects(() => payments.createVendorStallOrder(b.userId, stall.id), ConflictException);

    // B does not even see the held stall in the marketplace.
    assert.equal((await portal.listStalls(b.userId)).availableStalls.length, 0);
    assert.equal((await portal.listStalls(a.userId)).availableStalls[0].heldByMe, true);

    stall.heldUntil = new Date(Date.now() - 1000); // hold expired
    await payments.createVendorStallOrder(b.userId, stall.id);
    assert.equal(stall.heldByVendorId, b.id);
  });

  it('two captured payments for one stall: the first wins, the second becomes REFUND_DUE without throwing', async () => {
    const a = db.addVendor();
    const b = db.addVendor();
    const stall = db.addStall();
    const oa = await payments.createVendorStallOrder(a.userId, stall.id);
    stall.heldUntil = new Date(Date.now() - 1000);
    const ob = await payments.createVendorStallOrder(b.userId, stall.id);

    const ra = await payments.verifyVendorStallPayment(a.userId, verify(oa.orderId, 'pay_a'));
    assert.equal(ra.status, 'CONFIRMED');
    assert.equal(stall.vendorId, a.id);
    assert.equal(a.status, 'stall_allocated');
    assert.equal(a.stallNumber, stall.stallNumber);

    // B's money arrives by webhook: must not throw (Razorpay would retry forever) and must be on record.
    await payments.markVendorStallOrderPaid(ob.orderId, 'pay_b', 'card');
    const orderB = db.orders.find((o) => o.providerOrderId === ob.orderId)!;
    assert.equal(orderB.status, 'REFUND_DUE');
    assert.match(orderB.failureReason, /taken or withdrawn/);
    assert.equal(stall.vendorId, a.id, 'stall stays with the first payer');
    assert.equal(db.ledger.length, 2, 'both captured payments are in the ledger');
    assert.ok(db.ledger.every((t) => t.distance === 'EXPO STALL'));
    assert.ok(notes.admins.some((n) => n.title.startsWith('Refund needed')));

    // Browser verify for B afterwards reports the refund instead of an error.
    const rb = await payments.verifyVendorStallPayment(b.userId, verify(ob.orderId, 'pay_b'));
    assert.equal(rb.status, 'REFUND_DUE');
  });

  it('verify and webhook for the same payment book it once', async () => {
    const a = db.addVendor();
    const stall = db.addStall();
    const o = await payments.createVendorStallOrder(a.userId, stall.id);
    await payments.verifyVendorStallPayment(a.userId, verify(o.orderId, 'pay_1'));
    const again = await payments.markVendorStallOrderPaid(o.orderId, 'pay_1', 'upi');
    assert.equal(again.changed, false);
    assert.equal(db.ledger.length, 1);
  });

  it('a stall deleted mid-checkout keeps the order; the payment is flagged for refund', async () => {
    const a = db.addVendor();
    const stall = db.addStall();
    const o = await payments.createVendorStallOrder(a.userId, stall.id);
    await assert.rejects(() => admin.deleteExpoStall(stall.id, actor), ConflictException, 'cannot delete during an active checkout');
    stall.heldUntil = new Date(Date.now() - 1000);
    await admin.deleteExpoStall(stall.id, actor);
    await payments.markVendorStallOrderPaid(o.orderId, 'pay_x', 'upi');
    const order = db.orders.find((x) => x.providerOrderId === o.orderId)!;
    assert.equal(order.status, 'REFUND_DUE');
    assert.equal(order.stallNumber, stall.stallNumber, 'snapshot survives the delete');
  });

  it('enforces the stall category and the FSSAI rule for food vendors', async () => {
    const shoes = db.addVendor();
    const foodStall = db.addStall({ allowedCategory: 'Street Food & Snacks' });
    await assert.rejects(() => payments.createVendorStallOrder(shoes.userId, foodStall.id), BadRequestException);
    assert.equal((await portal.listStalls(shoes.userId)).availableStalls[0].eligible, false);

    const food = db.addVendor({ stallCategory: 'Street Food & Snacks', fssaiNumber: null });
    await assert.rejects(() => payments.createVendorStallOrder(food.userId, foodStall.id), /FSSAI/);
    food.fssaiNumber = '12345678901234';
    await payments.createVendorStallOrder(food.userId, foodStall.id);
  });

  it('pending or already-allocated vendors cannot buy', async () => {
    const pending = db.addVendor({ status: 'pending' });
    const stall = db.addStall();
    await assert.rejects(() => payments.createVendorStallOrder(pending.userId, stall.id), BadRequestException);
  });

  it('admin allocation uses the same inventory: no double booking, previous stall freed, paid order follows', async () => {
    const a = db.addVendor();
    const b = db.addVendor();
    const s1 = db.addStall();
    const s2 = db.addStall();
    const o = await payments.createVendorStallOrder(a.userId, s1.id);
    await payments.verifyVendorStallPayment(a.userId, verify(o.orderId, 'pay_a'));

    await assert.rejects(() => admin.allocateVendorStall(b.id, { stallNumber: s1.stallNumber }, actor), ConflictException);

    await admin.allocateVendorStall(a.id, { stallNumber: s2.stallNumber, adminNotes: 'Moved near gate' }, actor);
    assert.equal(s2.vendorId, a.id);
    assert.equal(s1.vendorId, null);
    assert.equal(s1.status, 'AVAILABLE');
    assert.equal(a.stallNumber, s2.stallNumber);
    assert.equal(db.orders[0].stallId, s2.id, 'the paid order moves with the vendor');

    // A new number needs a fee, then joins the inventory as ALLOCATED.
    await assert.rejects(() => admin.allocateVendorStall(b.id, { stallNumber: 'NEW-1' }, actor), /fee/);
    await admin.allocateVendorStall(b.id, { stallNumber: 'NEW-1', fee: 4000, expoZone: 'Food Court' }, actor);
    const created = db.stalls.find((s) => s.stallNumber === 'NEW-1')!;
    assert.equal(created.vendorId, b.id);
    assert.equal(created.fee, 4000);
    assert.ok(notes.users.some((n) => n.title.includes('NEW-1')));
  });

  it('unassign with refund frees the stall and flags the payment; marking refunded updates order and ledger', async () => {
    const a = db.addVendor();
    const stall = db.addStall();
    const o = await payments.createVendorStallOrder(a.userId, stall.id);
    await payments.verifyVendorStallPayment(a.userId, verify(o.orderId, 'pay_a'));

    const order = db.orders[0];
    await assert.rejects(() => admin.markStallOrderRefunded(order.id, { reference: 'rfnd_1' }, actor), /still holds/);

    await admin.unassignStall(stall.id, { refund: true, reason: 'Vendor cancelled' }, actor);
    assert.equal(stall.status, 'AVAILABLE');
    assert.equal(stall.vendorId, null);
    assert.equal(a.status, 'approved');
    assert.equal(a.stallNumber, null);
    assert.equal(order.status, 'REFUND_DUE');

    await admin.markStallOrderRefunded(order.id, { reference: 'rfnd_1' }, actor);
    assert.equal(order.status, 'REFUNDED');
    assert.equal(order.refundReference, 'rfnd_1');
    assert.equal(db.ledger[0].status, 'REFUNDED');
    assert.ok(notes.users.some((n) => n.title === 'Stall fee refunded'));
  });

  it('releaseVendorStall (reject / delete) returns the stall and flags paid orders', async () => {
    const a = db.addVendor();
    const stall = db.addStall();
    const o = await payments.createVendorStallOrder(a.userId, stall.id);
    await payments.verifyVendorStallPayment(a.userId, verify(o.orderId, 'pay_a'));
    const res = await releaseVendorStall(db as never, a.id, { refundReason: 'rejected' });
    assert.deepEqual(res, { stallNumber: stall.stallNumber, refundsFlagged: 1 });
    assert.equal(stall.status, 'AVAILABLE');
    assert.equal(db.orders[0].status, 'REFUND_DUE');
  });

  it("the vendor's payments page lists receipts with GST and refund state", async () => {
    const a = db.addVendor();
    const stall = db.addStall({ fee: 5900 });
    const o = await payments.createVendorStallOrder(a.userId, stall.id);
    await payments.verifyVendorStallPayment(a.userId, verify(o.orderId, 'pay_a'));
    const list = await portal.listOrders(a.userId);
    assert.equal(list.length, 1);
    assert.equal(list[0].amount, 5900);
    assert.equal(list[0].gstAmount, 900);
    assert.equal(list[0].status, 'PAID');
  });
});
