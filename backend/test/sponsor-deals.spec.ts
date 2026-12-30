import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../src/prisma/prisma.service';
import { AdminService } from '../src/modules/admin/admin.service';
import { SponsorDealsService, SponsorStaffActor } from '../src/modules/sponsors/sponsor-deals.service';
import { SponsorPaymentsService } from '../src/modules/payments/sponsor-payments.service';
import { PaymentGateway } from '../src/modules/payments/payment.gateway';
import { ReleaseSponsorPaymentDto, SendSponsorTermsDto } from '../src/modules/sponsors/dto/sponsors.dto';
import { sourceOf } from '../src/modules/admin/payment-analytics';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Sponsor deals end to end on an in-memory database: versioned terms (accept / ask for changes), the message history,
 * payment requests released by staff and paid through the gateway, the deliverables checklist, appeals, reminders,
 * and the version checks that stop a stale screen from overwriting someone else's change.
 */

type Row = Record<string, any>;

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return (v as Row[]).some((w) => matches(row, w));
    const cur = row[k];
    if (v === null) return cur == null;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('in' in v && !(v.in as unknown[]).some((x) => same(cur, x))) return false;
      if ('not' in v && (v.not === null ? cur == null : same(cur, v.not))) return false;
      if ('lt' in v && !(cur != null && cur < v.lt)) return false;
      if ('lte' in v && !(cur != null && cur <= v.lte)) return false;
      if ('gt' in v && !(cur != null && cur > v.gt)) return false;
      if ('gte' in v && !(cur != null && cur >= v.gte)) return false;
      return true;
    }
    return same(cur, v);
  });
}

class FakeDb {
  users: Row[] = [];
  sponsors: Row[] = [];
  terms: Row[] = [];
  messages: Row[] = [];
  payments: Row[] = [];
  orders: Row[] = [];
  deliverables: Row[] = [];
  offers: Row[] = [];
  giveaways: Row[] = [];
  audits: Row[] = [];
  ledger: Row[] = [];
  /** Simulates another request saving the next row between our read and our write. */
  raceOnce = false;
  private clock = 1_700_000_000_000;

  private tick() {
    this.clock += 1000;
    return new Date(this.clock);
  }

  /** Attaches the relations the services read (a couple of levels deep, which is all they use). */
  private hydrate(kind: string, row: Row, depth = 0): Row {
    const out: Row = { ...row };
    if (depth > 2) return out;
    if (kind === 'sponsor') {
      out.user = this.users.find((u) => u.id === row.userId);
      out.terms = this.terms.filter((t) => t.sponsorId === row.id).sort((a, b) => b.version - a.version);
      out.payments = this.payments.filter((p) => p.sponsorId === row.id);
      out._count = { deliverables: this.deliverables.filter((d) => d.sponsorId === row.id).length };
    }
    if (kind === 'payment') {
      out.orders = this.orders.filter((o) => o.paymentId === row.id).map((o) => ({ ...o }));
      out.sponsor = this.hydrate('sponsor', this.sponsors.find((s) => s.id === row.sponsorId)!, depth + 1);
    }
    if (kind === 'order') out.payment = this.hydrate('payment', this.payments.find((p) => p.id === row.paymentId)!, depth + 1);
    if (kind === 'terms' || kind === 'deliverable' || kind === 'offer' || kind === 'giveaway') {
      out.sponsor = this.hydrate('sponsor', this.sponsors.find((s) => s.id === row.sponsorId)!, depth + 1);
    }
    return out;
  }

  private table(kind: string, rows: () => Row[], set: (r: Row[]) => void, defaults: () => Row = () => ({})) {
    const find = (where: Row) => rows().find((r) => matches(r, where));
    const sorted = (list: Row[], orderBy?: Row | Row[]) => {
      const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((o) => Object.entries(o)[0]);
      return [...list].sort((a, b) => {
        for (const [k, dir] of keys) {
          if (a[k] < b[k]) return dir === 'asc' ? -1 : 1;
          if (a[k] > b[k]) return dir === 'asc' ? 1 : -1;
        }
        return 0;
      });
    };
    const api = {
      findUnique: async ({ where }: Row) => {
        const r = find(where);
        return r ? this.hydrate(kind, r) : null;
      },
      findUniqueOrThrow: async ({ where }: Row) => this.hydrate(kind, find(where)!),
      findFirst: async ({ where, orderBy }: Row) => {
        const r = sorted(rows().filter((x) => matches(x, where)), orderBy)[0];
        return r ? this.hydrate(kind, r) : null;
      },
      findMany: async ({ where, orderBy }: Row = {}) => sorted(rows().filter((x) => matches(x, where)), orderBy).map((r) => this.hydrate(kind, r)),
      count: async ({ where }: Row = {}) => rows().filter((x) => matches(x, where)).length,
      create: async ({ data }: Row) => {
        if (kind === 'payment' && rows().some((r) => r.reference === data.reference)) throw new Error('duplicate');
        const now = this.tick();
        const row = { id: randomUUID(), createdAt: now, updatedAt: now, ...defaults(), ...data };
        rows().push(row);
        return this.hydrate(kind, row);
      },
      createMany: async ({ data }: Row) => {
        for (const d of data as Row[]) await api.create({ data: d });
        return { count: (data as Row[]).length };
      },
      update: async ({ where, data }: Row) => {
        const r = find(where)!;
        // Read markers follow the fake clock, so "read before / after this message" is deterministic.
        for (const k of ['sponsorLastReadAt', 'staffLastReadAt']) if (data[k]) data = { ...data, [k]: this.tick() };
        Object.assign(r, data, { updatedAt: this.tick() });
        return this.hydrate(kind, r);
      },
      updateMany: async ({ where, data }: Row) => {
        if (this.raceOnce && where.id) {
          this.raceOnce = false;
          const r = rows().find((x) => x.id === where.id);
          if (r) r.updatedAt = this.tick();
        }
        const hit = rows().filter((x) => matches(x, where));
        hit.forEach((r) => Object.assign(r, data, { updatedAt: this.tick() }));
        return { count: hit.length };
      },
      delete: async ({ where }: Row) => {
        set(rows().filter((x) => !matches(x, where)));
        return {};
      },
      deleteMany: async ({ where }: Row) => {
        const before = rows().length;
        set(rows().filter((x) => !matches(x, where)));
        return { count: before - rows().length };
      },
      groupBy: async ({ where }: Row) => {
        const by = new Map<string, { createdAt: Date; count: number }>();
        for (const r of rows().filter((x) => matches(x, where))) {
          const prev = by.get(r.sponsorId);
          by.set(r.sponsorId, {
            createdAt: !prev || r.createdAt > prev.createdAt ? r.createdAt : prev.createdAt,
            count: (prev?.count ?? 0) + 1,
          });
        }
        return [...by.entries()].map(([sponsorId, v]) => ({ sponsorId, _max: { createdAt: v.createdAt }, _count: { _all: v.count } }));
      },
    };
    return api;
  }

  user = { findUnique: async ({ where }: Row) => this.users.find((u) => u.id === where.id) ?? null };
  sponsorProfile = this.table('sponsor', () => this.sponsors, (r) => (this.sponsors = r));
  sponsorTerms = this.table('terms', () => this.terms, (r) => (this.terms = r), () => ({ status: 'SENT', sentAt: new Date(), respondedAt: null, responseNote: null }));
  sponsorMessage = this.table('message', () => this.messages, (r) => (this.messages = r), () => ({ internal: false, topic: 'GENERAL', refId: null }));
  sponsorPayment = this.table(
    'payment',
    () => this.payments,
    (r) => (this.payments = r),
    () => ({ status: 'REQUESTED', paidAt: null, cancelledAt: null, cancelledReason: null, reminderSentAt: null, providerPaymentId: null, method: null }),
  );
  sponsorPaymentOrder = this.table('order', () => this.orders, (r) => (this.orders = r), () => ({ status: 'CREATED', currency: 'INR', providerPaymentId: null }));
  sponsorDeliverable = this.table('deliverable', () => this.deliverables, (r) => (this.deliverables = r), () => ({ status: 'TODO', owner: 'ORGANISER', proofUrl: null, dueDate: null }));
  sponsorOffer = this.table('offer', () => this.offers, (r) => (this.offers = r));
  sponsorGiveaway = this.table('giveaway', () => this.giveaways, (r) => (this.giveaways = r));
  auditLog = { create: async ({ data }: Row) => (this.audits.push(data), data) };
  paymentTransaction = { create: async ({ data }: Row) => (this.ledger.push(data), data) };
  $queryRaw = async () => [];

  async $transaction(arg: any) {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(this);
  }

  addSponsor(over: Row = {}) {
    const user = { id: randomUUID(), firstName: 'Asha', lastName: 'Rao', email: `brand${this.sponsors.length}@example.com`, phone: '9876543210', avatarKey: null, status: 'ACTIVE', role: 'SPONSOR' };
    this.users.push(user);
    const s = {
      id: randomUUID(), userId: user.id, brandName: 'Amrit Waters', industry: 'Beverages', tierInterest: 'Hydration', budgetBand: '₹5-10L',
      brandWebsite: null, proposalDeliverables: null, status: 'approved', decisionNote: null, submittedAt: new Date(), sponsorLastReadAt: null, staffLastReadAt: null, ...over,
    };
    this.sponsors.push(s);
    return { sponsor: s, user };
  }
}

class FakeGateway extends PaymentGateway {
  n = 0;
  isConfigured() {
    return true;
  }
  keyId() {
    return 'rzp_test_key';
  }
  async createOrder(input: { amountPaise: number; receipt: string }) {
    this.n += 1;
    return { id: `order_${this.n}`, amountPaise: input.amountPaise, currency: 'INR', receipt: input.receipt };
  }
  verifyPaymentSignature(_o: string, _p: string, signature: string) {
    return signature === 'good';
  }
  verifyWebhookSignature() {
    return true;
  }
}

const staff: SponsorStaffActor = { id: randomUUID(), email: 'staff@example.com', role: 'SUPER_ADMIN' };
const TERMS = { tier: 'Gold Partner', amountInr: 500000, inclusions: '- Logo on race t-shirt\n- Expo booth 6x3m\n• 10 VIP passes\n\n- logo on race T-shirt', paymentTerms: '50% now, 50% by Jan' };

function setup(status = 'approved') {
  const db = new FakeDb();
  const bell = new FakeNotifications();
  const prisma = db as unknown as PrismaService;
  const deals = new SponsorDealsService(prisma, bell.asService());
  const gateway = new FakeGateway();
  const pay = new SponsorPaymentsService(prisma, gateway, bell.asService());
  const admin = new AdminService(prisma, undefined, undefined, bell.asService());
  const { sponsor, user } = db.addSponsor({ status });
  db.users.push({ id: staff.id, firstName: 'Priya', lastName: 'Staff', email: staff.email, phone: null, status: 'ACTIVE' });
  return { db, bell, deals, pay, admin, gateway, sponsor, user };
}

describe('sponsor deals: terms', () => {
  it('only approved (or in-discussion) sponsors receive terms; each revision is a new version that replaces the open one', async () => {
    const pending = setup('pending');
    await assert.rejects(pending.deals.sendTerms(pending.sponsor.id, TERMS, staff), BadRequestException);

    const { db, bell, deals, sponsor, user } = setup();
    const v1 = await deals.sendTerms(sponsor.id, TERMS, staff);
    assert.equal(v1.version, 1);
    assert.equal(bell.users.at(-1)!.userId, user.id);
    assert.equal(bell.users.at(-1)!.href, '/dashboard/sponsor/deal');
    const v2 = await deals.sendTerms(sponsor.id, { ...TERMS, amountInr: 450000 }, staff);
    assert.equal(v2.version, 2);
    assert.equal(db.terms.find((t) => t.version === 1)!.status, 'SUPERSEDED');
    // The sponsor cannot accept the version that was replaced.
    await assert.rejects(deals.acceptTerms(user.id, v1.id), ConflictException);
    assert.ok(db.audits.some((a) => a.action === 'SEND_SPONSOR_TERMS'));
  });

  it('accepting turns the inclusions into checklist items (no duplicates) and tells the organisers', async () => {
    const { db, bell, deals, sponsor, user } = setup();
    const v1 = await deals.sendTerms(sponsor.id, TERMS, staff);
    const res = await deals.acceptTerms(user.id, v1.id, 'Looks good');
    assert.equal(res.deliverablesAdded, 3);
    assert.deepEqual(db.deliverables.map((d) => d.title).sort(), ['10 VIP passes', 'Expo booth 6x3m', 'Logo on race t-shirt']);
    assert.equal(db.terms[0].status, 'ACCEPTED');
    assert.equal(bell.admins.at(-1)!.href, `/admin/sponsor-deals/${sponsor.id}`);
    await assert.rejects(deals.acceptTerms(user.id, v1.id), ConflictException);

    // A later revision, once accepted, replaces the old agreement and adds only new lines.
    const v2 = await deals.sendTerms(sponsor.id, { ...TERMS, inclusions: `${TERMS.inclusions}\n- Stage mention at the finish` }, staff);
    const deal = await deals.sponsorDeal(user.id);
    assert.equal(deal.stage, 'REVISION_SENT');
    assert.equal(deal.summary.agreedInr, 500000);
    await deals.acceptTerms(user.id, v2.id);
    assert.equal(db.terms.find((t) => t.version === 1)!.status, 'SUPERSEDED');
    assert.equal(db.deliverables.length, 4);
    assert.equal((await deals.sponsorDeal(user.id)).stage, 'AGREED');
  });

  it('asking for changes records the reason in the history and closes that version', async () => {
    const { db, bell, deals, sponsor, user } = setup();
    const v1 = await deals.sendTerms(sponsor.id, TERMS, staff);
    await deals.requestTermsChanges(user.id, v1.id, 'Can the booth be 9x3m?');
    assert.equal(db.terms[0].status, 'CHANGES_REQUESTED');
    assert.match(db.messages.at(-1)!.body, /9x3m/);
    assert.equal(db.messages.at(-1)!.authorType, 'SPONSOR');
    assert.match(bell.admins.at(-1)!.title, /asked for changes/);
    await assert.rejects(deals.acceptTerms(user.id, v1.id), ConflictException);
    assert.equal((await deals.sponsorDeal(user.id)).stage, 'CHANGES_REQUESTED');
  });

  it('a sponsor cannot touch another sponsor\'s terms, and terms must be validated', async () => {
    const { db, deals, sponsor } = setup();
    const v1 = await deals.sendTerms(sponsor.id, TERMS, staff);
    const other = db.addSponsor();
    await assert.rejects(deals.acceptTerms(other.user.id, v1.id), NotFoundException);
    const bad = await validate(plainToInstance(SendSponsorTermsDto, { tier: '', amountInr: 0, inclusions: '' }));
    assert.deepEqual(bad.map((e) => e.property).sort(), ['amountInr', 'inclusions', 'tier']);
  });
});

describe('sponsor deals: messages', () => {
  it('both sides message each other with notifications; staff-only notes stay hidden; unread counts reset on open', async () => {
    const { bell, deals, sponsor, user } = setup();
    await deals.sponsorPostMessage(user.id, { body: 'Can we discuss the hydration tier?' });
    assert.equal(bell.admins.at(-1)!.href, `/admin/sponsor-deals/${sponsor.id}`);

    const list = await deals.adminListDeals();
    assert.equal(list[0].unread, 1);
    const adminView = await deals.adminDeal(sponsor.id);
    assert.equal(adminView.unread, 1);
    assert.equal((await deals.adminListDeals())[0].unread, 0);

    const before = bell.users.length;
    await deals.staffPostMessage(sponsor.id, { body: 'Budget is tight, offer Silver first', internal: true }, staff);
    assert.equal(bell.users.length, before, 'internal notes notify nobody');
    await deals.staffPostMessage(sponsor.id, { body: 'Yes, happy to. How about Thursday?' }, staff);
    assert.equal(bell.users.at(-1)!.userId, user.id);

    const mine = await deals.sponsorDeal(user.id);
    assert.equal(mine.unread, 1);
    assert.ok(mine.messages.every((m) => !m.internal));
    assert.ok(mine.messages.some((m) => m.authorName.startsWith('Priya Staff')));
    assert.equal((await deals.adminDeal(sponsor.id)).messages.filter((m) => m.internal).length, 1);
  });

  it('rejected or suspended sponsors cannot use the deal', async () => {
    const rejected = setup('rejected');
    await assert.rejects(rejected.deals.sponsorDeal(rejected.user.id), ForbiddenException);
    const s = setup();
    s.user.status = 'SUSPENDED';
    await assert.rejects(s.deals.sponsorPostMessage(s.user.id, { body: 'hi' }), ForbiddenException);
  });
});

describe('sponsor deals: payment requests', () => {
  it('staff release an amount; the sponsor is told; only approved sponsors can be asked to pay', async () => {
    const pending = setup('discussion');
    await assert.rejects(pending.deals.releasePayment(pending.sponsor.id, { title: 'Gold', amountInr: 1000 }, staff), BadRequestException);

    const { db, bell, deals, sponsor, user } = setup();
    const p = await deals.releasePayment(sponsor.id, { title: 'Gold — first instalment', amountInr: 250000, dueDate: '2027-01-31' }, staff);
    assert.match(p.reference, /^SP-[0-9A-F]{8}$/);
    assert.equal(p.status, 'REQUESTED');
    assert.equal(p.dueDate, '2027-01-31');
    assert.equal(bell.users.at(-1)!.userId, user.id);
    assert.equal(bell.users.at(-1)!.href, '/dashboard/sponsor/payments');
    assert.match(bell.users.at(-1)!.title, /2,50,000/);
    assert.ok(db.messages.some((m) => m.topic === 'PAYMENT' && m.authorType === 'SYSTEM'));
    assert.equal((await deals.sponsorPayments(user.id)).summary.requestedInr, 250000);
    await assert.rejects(deals.releasePayment(sponsor.id, { title: 'x', amountInr: 1, dueDate: '2027-02-30' }, staff), BadRequestException);
    const tooBig = await validate(plainToInstance(ReleaseSponsorPaymentDto, { title: 'x', amountInr: 30_000_000 }));
    assert.equal(tooBig[0].property, 'amountInr');
  });

  it('a stale screen cannot change a request; a paid or cancelled one cannot be changed at all', async () => {
    const { db, deals, sponsor } = setup();
    const p = await deals.releasePayment(sponsor.id, { title: 'Gold', amountInr: 100000 }, staff);
    await assert.rejects(deals.updatePayment(p.id, { amountInr: 90000, version: '2020-01-01T00:00:00.000Z' }, staff), ConflictException);
    db.raceOnce = true;
    await assert.rejects(deals.updatePayment(p.id, { amountInr: 90000, version: p.updatedAt }, staff), ConflictException);
    const fresh = db.payments[0];
    const edited = await deals.updatePayment(p.id, { amountInr: 90000, version: fresh.updatedAt.toISOString() }, staff);
    assert.equal(edited.amountInr, 90000);

    const cancelled = await deals.cancelPayment(p.id, { reason: 'Moved to next instalment', version: edited.updatedAt }, staff);
    assert.equal(cancelled.status, 'CANCELLED');
    await assert.rejects(deals.updatePayment(p.id, { amountInr: 1 }, staff), BadRequestException);

    const q = await deals.releasePayment(sponsor.id, { title: 'Silver', amountInr: 5000 }, staff);
    db.payments.find((x) => x.id === q.id)!.status = 'PAID';
    await assert.rejects(deals.cancelPayment(q.id, { reason: 'oops' }, staff), BadRequestException);
    assert.ok(db.audits.some((a) => a.action === 'CANCEL_SPONSOR_PAYMENT'));
  });

  it('the sponsor pays the stored amount once; verify and the webhook together book it once, in the sponsorship ledger', async () => {
    const { db, bell, deals, pay, sponsor, user } = setup();
    const p = await deals.releasePayment(sponsor.id, { title: 'Gold', amountInr: 250000 }, staff);
    const order = await pay.createOrder(user.id, p.id);
    assert.equal(order.amountPaise, 25_000_000);
    assert.equal((await pay.createOrder(user.id, p.id)).orderId, order.orderId, 'an open order is reused');

    const other = db.addSponsor();
    await assert.rejects(pay.createOrder(other.user.id, p.id), NotFoundException);
    await assert.rejects(pay.verify(user.id, { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'bad' }), BadRequestException);

    const res = await pay.verify(user.id, { razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'good' });
    assert.equal(res.status, 'PAID');
    assert.equal((await pay.markPaid(order.orderId, 'pay_1', 'upi')).changed, false, 'the webhook after verify changes nothing');
    assert.equal(db.payments[0].status, 'PAID');
    assert.equal(db.ledger.length, 1);
    assert.equal(db.ledger[0].amount, 250000);
    assert.equal(sourceOf(db.ledger[0].distance), 'SPONSORSHIPS');
    assert.ok(bell.users.some((n) => n.title === 'Payment received: ₹2,50,000'));
    assert.ok(bell.admins.some((n) => n.title === 'Amrit Waters paid ₹2,50,000' && n.href === `/admin/sponsor-deals/${sponsor.id}`));
    await assert.rejects(pay.createOrder(user.id, p.id), ConflictException);
    await assert.rejects(deals.updatePayment(p.id, { amountInr: 1 }, staff), BadRequestException);
    assert.equal((await deals.sponsorPayments(user.id)).summary.paidInr, 250000);
  });

  it('money that arrives for a changed or cancelled request is kept as a refund due, and staff are told', async () => {
    const { db, bell, deals, pay, sponsor, user } = setup();
    const p = await deals.releasePayment(sponsor.id, { title: 'Gold', amountInr: 1000 }, staff);
    const order = await pay.createOrder(user.id, p.id);
    await deals.updatePayment(p.id, { amountInr: 1200 }, staff);
    await pay.markPaid(order.orderId, 'pay_old', 'card');
    assert.equal(db.orders[0].status, 'REFUND_DUE');
    assert.equal(db.payments[0].status, 'REQUESTED', 'the request stays payable at the new amount');
    assert.match(db.ledger[0].notes, /^REFUND DUE/);
    assert.ok(bell.admins.some((n) => /Refund needed/.test(n.title)));
    assert.equal((await deals.adminListPayments())[0].refundDue.length, 1);

    const order2 = await pay.createOrder(user.id, p.id);
    assert.equal(order2.amountPaise, 120000);
    await deals.cancelPayment(p.id, { reason: 'Deal changed' }, staff);
    await pay.markPaid(order2.orderId, 'pay_late', 'upi');
    assert.equal(db.orders.find((o) => o.providerOrderId === order2.orderId)!.status, 'REFUND_DUE');
    assert.match(db.orders.find((o) => o.providerOrderId === order2.orderId)!.failureReason, /cancelled/);
  });

  it('a request is reminded once before its due date; an overdue one also alerts staff', async () => {
    const { bell, deals, sponsor } = setup();
    const now = new Date('2027-01-20T06:00:00.000Z');
    await deals.releasePayment(sponsor.id, { title: 'Soon', amountInr: 100, dueDate: '2027-01-22' }, staff);
    await deals.releasePayment(sponsor.id, { title: 'Later', amountInr: 100, dueDate: '2027-03-01' }, staff);
    await deals.releasePayment(sponsor.id, { title: 'Late', amountInr: 100, dueDate: '2027-01-10' }, staff);
    const before = bell.admins.length;
    assert.equal((await deals.runPaymentReminders(now)).reminded, 2);
    assert.equal((await deals.runPaymentReminders(now)).reminded, 0);
    assert.equal(bell.admins.length - before, 1);
    assert.ok(bell.users.some((n) => /overdue/.test(n.title)));
  });
});

describe('sponsor deals: checklist and appeals', () => {
  it('staff manage the checklist; a sponsor updates only the items they owe, with version checks', async () => {
    const { db, bell, deals, sponsor, user } = setup();
    const theirs = await deals.createDeliverable(sponsor.id, { title: 'Send logo artwork (vector)', owner: 'SPONSOR', dueDate: '2027-01-05' }, staff);
    const ours = await deals.createDeliverable(sponsor.id, { title: 'Logo on t-shirt' }, staff);
    assert.equal(bell.users.at(-1)!.href, '/dashboard/sponsor/checklist');
    await assert.rejects(deals.sponsorUpdateDeliverable(user.id, ours.id, { status: 'DONE' }), ForbiddenException);
    await assert.rejects(deals.sponsorUpdateDeliverable(user.id, theirs.id, { status: 'DONE', version: '2020-01-01T00:00:00.000Z' }), ConflictException);
    const done = await deals.sponsorUpdateDeliverable(user.id, theirs.id, { status: 'DONE', proofUrl: 'https://drive.example.com/logo.svg', version: theirs.updatedAt });
    assert.equal(done.status, 'DONE');
    assert.match(bell.admins.at(-1)!.title, /updated a checklist item/);

    await deals.updateDeliverable(ours.id, { status: 'DONE', proofUrl: 'https://example.com/photo.jpg', version: ours.updatedAt }, staff);
    assert.equal(bell.users.at(-1)!.title, 'Delivered: Logo on t-shirt');
    await deals.deleteDeliverable(ours.id, staff);
    assert.equal(db.deliverables.length, 1);
    assert.equal(bell.users.at(-1)!.title, 'Checklist item removed');
  });

  it('a rejected offer can be appealed (back to review); an approved one gets a change request and stays approved', async () => {
    const { db, bell, deals, sponsor, user } = setup();
    const now = new Date();
    const rejected = { id: randomUUID(), sponsorId: sponsor.id, title: 'Hydration at KM 10', status: 'REJECTED', updatedAt: now, reviewedAt: now };
    const approved = { id: randomUUID(), sponsorId: sponsor.id, title: 'Energy gel', status: 'APPROVED', updatedAt: now };
    db.offers.push(rejected);
    db.giveaways.push(approved);

    const r = await deals.appealItem(user.id, 'offer', rejected.id, 'We can double the bottles this time.');
    assert.deepEqual([r.reopened, r.status], [true, 'PENDING']);
    assert.equal(db.offers[0].status, 'PENDING');
    assert.match(bell.admins.at(-1)!.title, /appeal on offer/);

    const c = await deals.appealItem(user.id, 'giveaway', approved.id, 'Can we change the quantity to 3000?');
    assert.deepEqual([c.reopened, c.status], [false, 'APPROVED']);
    assert.match(bell.admins.at(-1)!.title, /change request/);
    assert.equal(db.messages.filter((m) => m.authorType === 'SPONSOR').length, 2);

    const other = db.addSponsor();
    await assert.rejects(deals.appealItem(other.user.id, 'offer', rejected.id, 'not mine at all'), NotFoundException);
  });
});

describe('sponsor deals: admin decisions', () => {
  it('a decision on an offer the sponsor changed after the admin opened it is refused; it is kept in the history', async () => {
    const { db, bell, admin, sponsor } = setup();
    const seen = new Date('2026-12-01T00:00:00.000Z');
    db.offers.push({ id: randomUUID(), sponsorId: sponsor.id, title: 'Hydration', status: 'PENDING', adminNote: null, updatedAt: seen });
    const id = db.offers[0].id;
    await assert.rejects(admin.reviewSponsorOffer(id, 'approve', undefined, staff, '2026-11-30T00:00:00.000Z'), ConflictException);
    db.raceOnce = true;
    await assert.rejects(admin.reviewSponsorOffer(id, 'approve', undefined, staff, seen.toISOString()), ConflictException);
    assert.equal(db.offers[0].status, 'PENDING');

    const ok = await admin.reviewSponsorOffer(id, 'reject', 'Too late for the kit', staff, db.offers[0].updatedAt.toISOString());
    assert.equal(ok.status, 'REJECTED');
    assert.match(db.messages.at(-1)!.body, /not approved. Note: Too late for the kit/);
    assert.equal(bell.users.at(-1)!.title, 'Sponsor offer not approved');
  });

  it('deleting a giveaway tells the sponsor', async () => {
    const { db, bell, admin, sponsor, user } = setup();
    db.giveaways.push({ id: randomUUID(), sponsorId: sponsor.id, title: 'Gel', status: 'APPROVED', updatedAt: new Date() });
    await admin.deleteSponsorGiveaway(db.giveaways[0].id, staff);
    assert.equal(bell.users.at(-1)!.userId, user.id);
    assert.equal(bell.users.at(-1)!.title, 'Sponsor giveaway removed');
  });

  it('a sponsor application can be put "in discussion" with a note; other application types cannot', async () => {
    const { db, bell, admin, deals, sponsor, user } = setup('pending');
    const res = await admin.reviewApplication('sponsor', sponsor.id, 'discuss', staff, 'Which tier fits your budget?');
    assert.equal(res.status, 'discussion');
    assert.equal(db.sponsors[0].decisionNote, 'Which tier fits your budget?');
    assert.match(bell.users.at(-1)!.message, /Which tier fits your budget\?/);
    assert.equal(bell.users.at(-1)!.href, '/dashboard/sponsor/deal');
    // In discussion the organisers can already send terms, and the sponsor can answer them.
    const v1 = await deals.sendTerms(sponsor.id, TERMS, staff);
    await deals.acceptTerms(user.id, v1.id);
    await assert.rejects(admin.reviewApplication('vendor', randomUUID(), 'discuss', staff), BadRequestException);
  });
});
