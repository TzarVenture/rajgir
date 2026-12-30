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
import { VendorOpsService } from '../src/modules/registrations/vendor-ops.service';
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
    if (cond === undefined) return true;
    const v = row[k];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond) return cond.not === null ? v != null : v !== cond.not;
      if ('lt' in cond) return v != null && v < cond.lt;
      if ('gt' in cond) return v != null && v > cond.gt;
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
  interests: Row[] = [];
  ledger: Row[] = [];
  products: Row[] = [];
  messages: Row[] = [];
  audits: Row[] = [];
  private tick = 0;
  /** A strictly later timestamp on every write, like Prisma's @updatedAt. */
  stamp = () => new Date(Date.now() + ++this.tick);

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
      electricPowerRequired: false,
      productsStatus: 'APPROVED',
      productsSubmittedAt: null,
      productsReviewedAt: null,
      productsReviewedBy: null,
      productsReviewNote: null,
      productsUpdatedAt: new Date(),
      staffLastReadAt: null,
      vendorLastReadAt: null,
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
      holdKind: null,
      powerFee: 0,
      updatedAt: new Date(),
      ...opts,
    };
    this.stalls.push(s);
    return s;
  }

  private userOf = (id: string) => this.users.find((u) => u.id === id)!;
  private withVendor = (v: Row | undefined) =>
    v
      ? {
          ...v,
          user: this.userOf(v.userId),
          expoStall: this.stalls.find((s) => s.vendorId === v.id) ?? null,
          products: this.products.filter((p) => p.vendorId === v.id),
          messages: this.messages.filter((m) => m.vendorId === v.id),
          stallOrders: this.orders.filter((o) => o.vendorId === v.id && o.status !== 'CREATED'),
        }
      : null;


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
      hit.forEach((s) => Object.assign(s, data, { updatedAt: this.stamp() }));
      return { count: hit.length };
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const s = this.stalls.find((x) => x.id === where.id)!;
      Object.assign(s, data, { updatedAt: this.stamp() });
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

  expoStallInterest = {
    findMany: async ({ where }: { where?: Row } = {}) =>
      this.interests
        .filter((i) => matches(where, i))
        .map((i) => ({
          ...i,
          stall: this.stalls.find((s) => s.id === i.stallId) ?? null,
          vendor: this.vendors.find((v) => v.id === i.vendorId) ?? null,
        })),
    findFirst: async ({ where }: { where?: Row } = {}) =>
      this.interests
        .filter((i) => matches(where, i))
        .map((i) => ({
          ...i,
          stall: this.stalls.find((s) => s.id === i.stallId) ?? null,
          vendor: this.vendors.find((v) => v.id === i.vendorId) ?? null,
        }))[0] ?? null,
    findUnique: async ({ where }: { where: Row }) => this.interests.find((i) => i.id === where.id) ?? null,
    count: async ({ where }: { where?: Row } = {}) => this.interests.filter((i) => matches(where, i)).length,
    create: async ({ data }: { data: Row }) => {
      const row = { id: randomUUID(), status: 'INTERESTED', createdAt: this.stamp(), updatedAt: new Date(), ...data };
      this.interests.push(row);
      return row;
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const row = this.interests.find((i) => i.id === where.id)!;
      Object.assign(row, data, { updatedAt: this.stamp() });
      return row;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = this.interests.filter((i) => matches(where, i));
      hit.forEach((i) => Object.assign(i, data, { updatedAt: this.stamp() }));
      return { count: hit.length };
    },
  };

  vendorProduct = {
    findMany: async ({ where }: { where?: Row } = {}) => this.products.filter((p) => matches(where, p)),
    count: async ({ where }: { where?: Row } = {}) => this.products.filter((p) => matches(where, p)).length,
    findUnique: async ({ where }: { where: Row }) => this.products.find((p) => p.id === where.id) ?? null,
    create: async ({ data }: { data: Row }) => {
      const p = { id: randomUUID(), status: 'PENDING', reviewNote: null, createdAt: this.stamp(), updatedAt: new Date(), ...data };
      this.products.push(p);
      return p;
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const p = this.products.find((x) => x.id === where.id)!;
      Object.assign(p, data, { updatedAt: this.stamp() });
      return p;
    },
    delete: async ({ where }: { where: Row }) => {
      this.products = this.products.filter((p) => p.id !== where.id);
    },
  };

  vendorMessage = {
    create: async ({ data }: { data: Row }) => {
      const m = { id: randomUUID(), authorId: null, authorName: null, internal: false, createdAt: this.stamp(), ...data };
      this.messages.push(m);
      return m;
    },
    findMany: async ({ where }: { where?: Row } = {}) => this.messages.filter((m) => matches(where, m)),
    count: async ({ where }: { where?: Row } = {}) =>
      this.messages.filter((m) => matches({ ...where, authorRole: undefined }, m) && (!where?.authorRole?.not || m.authorRole !== where.authorRole.not)).length,
  };

  auditLog = {
    create: async ({ data }: { data: Row }) => {
      this.audits.push(data);
      return data;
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

describe('Vendor products, review, reservations and messages', () => {
  let db: FakeStallPrisma;
  let notes: FakeNotifications;
  let payments: PaymentsService;
  let admin: AdminVendorsService;
  let portal: VendorPortalService;
  let ops: VendorOpsService;
  const HOUR = 3_600_000;

  beforeEach(() => {
    db = new FakeStallPrisma();
    notes = new FakeNotifications();
    const prisma = db as unknown as PrismaService;
    payments = new PaymentsService(prisma, new FakeGateway(), notes.asService());
    const auditStub = { recordAuditLog: async () => undefined } as unknown as AdminService;
    const storageStub = { privateConfigured: false } as unknown as StorageService;
    admin = new AdminVendorsService(prisma, auditStub, storageStub, notes.asService());
    portal = new VendorPortalService(prisma, storageStub, notes.asService());
    ops = new VendorOpsService(prisma, { privateConfigured: false } as any, notes.asService());
  });

  const chai = { name: 'Masala chai', description: 'Ginger tea in kulhads', kind: 'DRINK', priceMin: 20, priceMax: 30 };
  const momo = { name: 'Veg momos', description: 'Six steamed momos', kind: 'FOOD', priceMin: 80, priceMax: 80 };

  it('a vendor cannot pay for a stall until the organisers approve their product list', async () => {
    const v = db.addVendor({ productsStatus: 'DRAFT' });
    const stall = db.addStall();
    await assert.rejects(() => payments.createVendorStallOrder(v.userId, stall.id), /approve your product list/);
    await assert.rejects(() => ops.submitProducts(v.userId, {}), /at least one product/);
    await assert.rejects(() => ops.createProduct(v.userId, { ...chai, priceMin: 50, priceMax: 10 }), /highest price/);
    await ops.createProduct(v.userId, chai);
    assert.equal(v.productsStatus, 'DRAFT');
    assert.equal((await ops.myProducts(v.userId)).canPay, false);
  });

  it('sending the list reserves the chosen stall for review; other vendors cannot see or buy it', async () => {
    const v = db.addVendor({ productsStatus: 'DRAFT' });
    const other = db.addVendor();
    const stall = db.addStall();
    await ops.createProduct(v.userId, chai);
    const res = await ops.submitProducts(v.userId, { stallId: stall.id });
    assert.equal(res.status, 'SUBMITTED');
    assert.equal(v.productsStatus, 'SUBMITTED');
    assert.equal(stall.heldByVendorId, v.id);
    assert.equal(stall.holdKind, 'REVIEW');
    assert.ok(stall.heldUntil.getTime() > Date.now() + 71 * HOUR);
    assert.ok(notes.admins.some((n) => n.title === `Products to review: ${v.businessName}` && n.href === `/admin/vendors/${v.id}`));
    assert.equal((await portal.listStalls(other.userId)).availableStalls.length, 0);
    await assert.rejects(() => payments.createVendorStallOrder(other.userId, stall.id), ConflictException);
    // Sending again while under review does not notify the organisers twice.
    const before = notes.admins.length;
    await ops.submitProducts(v.userId, {});
    assert.equal(notes.admins.length, before);
    // A pending vendor can send a list but cannot reserve a stall.
    const pending = db.addVendor({ status: 'pending', productsStatus: 'DRAFT' });
    await ops.createProduct(pending.userId, chai);
    await assert.rejects(() => ops.submitProducts(pending.userId, { stallId: db.addStall().id }), /once your application is approved/);
  });

  it('the review is refused on an old copy; approval keeps the stall for payment and the vendor pays fee + power', async () => {
    const v = db.addVendor({ productsStatus: 'DRAFT', electricPowerRequired: true, stallCategory: 'Street Food & Snacks', fssaiNumber: '12345678901234' });
    const stall = db.addStall({ fee: 5000, powerFee: 750 });
    await ops.createProduct(v.userId, chai);
    const { product: momoRow } = await ops.createProduct(v.userId, momo);
    await ops.submitProducts(v.userId, { stallId: stall.id });
    const version = (await ops.myProducts(v.userId)).version;

    await assert.rejects(() => ops.reviewProducts(v.id, { decision: 'CHANGES', version }, actor), /what to change/);
    await ops.updateProduct(v.userId, momoRow.id, { priceMax: 90 }); // the vendor edits while the reviewer has the page open
    await assert.rejects(() => ops.reviewProducts(v.id, { decision: 'APPROVE', version }, actor), /changed after you opened it/);

    const fresh = (await ops.myProducts(v.userId)).version;
    const out = await ops.reviewProducts(v.id, { decision: 'APPROVE', version: fresh, items: [{ id: momoRow.id, status: 'REJECTED', note: 'Momos are covered by the food court' }] }, actor);
    assert.deepEqual(out, { status: 'APPROVED', approved: 1, rejected: 1 });
    assert.equal(stall.holdKind, 'PAY');
    assert.ok(stall.heldUntil.getTime() > Date.now() + 47 * HOUR);
    assert.equal(db.products.find((p) => p.id === momoRow.id)!.reviewNote, 'Momos are covered by the food court');
    assert.ok(notes.users.some((n) => n.title.startsWith('Product list approved')));
    assert.ok(db.messages.some((m) => m.authorRole === 'SYSTEM' && /not allowed: Veg momos/.test(m.body)));
    assert.ok(db.audits.some((a) => a.action === 'VENDOR_PRODUCTS_APPROVE' && a.summary.length <= 400));

    const order = await payments.createVendorStallOrder(v.userId, stall.id);
    assert.equal(order.amountPaise, 575_000, 'stall fee + power charge');
    assert.ok(stall.heldUntil.getTime() > Date.now() + 47 * HOUR, 'checkout does not shorten the payment hold');
    assert.equal(db.orders[0].powerFeePaise, 75_000);
    const done = await payments.verifyVendorStallPayment(v.userId, verify(order.orderId, 'pay_v'));
    assert.equal(done.status, 'CONFIRMED');
    assert.equal(stall.holdKind, null);
    assert.equal((await portal.listOrders(v.userId))[0].powerFee, 750);
  });

  it('editing an approved list sends it back for review; removing a rejected item does not', async () => {
    const v = db.addVendor({ productsStatus: 'DRAFT' });
    const { product: a } = await ops.createProduct(v.userId, chai);
    const { product: b } = await ops.createProduct(v.userId, momo);
    await ops.submitProducts(v.userId, {});
    await ops.reviewProducts(v.id, { decision: 'APPROVE', items: [{ id: b.id, status: 'REJECTED' }] }, actor);
    await ops.deleteProduct(v.userId, b.id);
    assert.equal(v.productsStatus, 'APPROVED');
    await ops.updateProduct(v.userId, a.id, { description: 'Now with cardamom' });
    assert.equal(v.productsStatus, 'DRAFT');
    assert.equal(db.products.find((p) => p.id === a.id)!.status, 'PENDING');
    await assert.rejects(() => payments.createVendorStallOrder(v.userId, db.addStall().id), /approve your product list/);
  });

  it('rejecting the list releases the reserved stall; asking for changes keeps it', async () => {
    const v = db.addVendor({ productsStatus: 'DRAFT' });
    const stall = db.addStall();
    await ops.createProduct(v.userId, chai);
    await ops.submitProducts(v.userId, { stallId: stall.id });
    await ops.reviewProducts(v.id, { decision: 'CHANGES', note: 'Add prices for each size' }, actor);
    assert.equal(v.productsStatus, 'CHANGES_REQUESTED');
    assert.equal(stall.heldByVendorId, v.id);
    await ops.submitProducts(v.userId, {});
    await ops.reviewProducts(v.id, { decision: 'REJECT', note: 'Not suitable for the expo' }, actor);
    assert.equal(v.productsStatus, 'REJECTED');
    assert.equal(stall.heldByVendorId, null);
    assert.ok(db.products.every((p) => p.status === 'REJECTED'));
    await assert.rejects(() => ops.reviewProducts(db.addVendor({ productsStatus: 'DRAFT' }).id, { decision: 'APPROVE' }, actor), /not sent their product list/);
  });

  it('staff edit stall rates: refused for a sold stall or an old copy; a vendor holding it is told; no power point blocks power users', async () => {
    const owner = db.addVendor();
    const sold = db.addStall();
    const o = await payments.createVendorStallOrder(owner.userId, sold.id);
    await payments.verifyVendorStallPayment(owner.userId, verify(o.orderId, 'pay_o'));
    await assert.rejects(() => admin.updateExpoStall(sold.id, { fee: 9000 }, actor), /belongs to/);
    await admin.updateExpoStall(sold.id, { moveInSlot: '20 Nov, 7 AM' }, actor);
    assert.equal(owner.moveInSlot, '20 Nov, 7 AM');
    assert.ok(notes.users.some((n) => n.userId === owner.userId && n.title === `Stall ${sold.stallNumber} updated`));

    const holder = db.addVendor({ productsStatus: 'DRAFT' });
    const stall = db.addStall();
    await ops.createProduct(holder.userId, chai);
    await ops.submitProducts(holder.userId, { stallId: stall.id });
    const oldVersion = new Date(0).toISOString();
    await assert.rejects(() => admin.updateExpoStall(stall.id, { fee: 6000, version: oldVersion }, actor), /changed by someone else/);
    await admin.updateExpoStall(stall.id, { fee: 6000, powerFee: 500, version: stall.updatedAt.toISOString() }, actor);
    assert.equal(stall.fee, 6000);
    assert.ok(notes.users.some((n) => n.userId === holder.userId && /changed to ₹6,000/.test(n.message)));
    await admin.updateExpoStall(stall.id, { allowedCategory: 'Street Food & Snacks' }, actor);
    assert.equal(stall.heldByVendorId, null, 'a vendor outside the new category loses the hold');

    const checkout = db.addStall();
    const buyer = db.addVendor();
    await payments.createVendorStallOrder(buyer.userId, checkout.id);
    await assert.rejects(() => admin.updateExpoStall(checkout.id, { fee: 1 }, actor), /paying for stall/);

    const noPower = db.addStall({ powerFee: null });
    const needsPower = db.addVendor({ electricPowerRequired: true });
    await assert.rejects(() => payments.createVendorStallOrder(needsPower.userId, noPower.id), /no power point/);
    const list = await admin.listExpoStalls();
    assert.equal(list.find((s) => s.id === checkout.id)!.holdState, 'CHECKOUT');
  });

  it('messages go both ways; staff-only notes never reach the vendor; unread counts reset on open', async () => {
    const v = db.addVendor();
    await ops.vendorPostMessage(v.userId, 'Can I get a corner stall?');
    assert.ok(notes.admins.some((n) => n.title === `Message from ${v.businessName}`));
    await ops.staffPostMessage(v.id, { body: 'Corners are sold out, sorry.' }, actor);
    await ops.staffPostMessage(v.id, { body: 'STAFF ONLY: late payer last year', internal: true }, actor);
    assert.equal(notes.users.filter((n) => n.userId === v.userId && n.title === 'New message from the expo desk').length, 1);
    assert.equal((await ops.myProducts(v.userId)).unreadMessages, 1);
    const thread = await ops.myThread(v.userId);
    assert.deepEqual(thread.messages.map((m) => m.body), ['Can I get a corner stall?', 'Corners are sold out, sorry.']);
    assert.equal((await ops.myProducts(v.userId)).unreadMessages, 0);
    const detail = await ops.adminVendor(v.id);
    assert.equal(detail.vendor.messages.length, 3);
    assert.ok(!('fssaiDocKey' in detail.vendor));
  });
});
