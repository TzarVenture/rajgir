import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ParseUUIDPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PrismaService } from '../src/prisma/prisma.service';
import { SupabaseService } from '../src/modules/supabase/supabase.service';
import { AdminService } from '../src/modules/admin/admin.service';
import { GroupOpsService } from '../src/modules/registrations/group-ops.service';
import { CreateSponsorGiveawayDto, CreateSponsorOfferDto } from '../src/modules/registrations/dto/group-ops.dto';
import { FakeNotifications } from './support/notificationsFake';

/**
 * The sponsor portal end to end, on an in-memory database: a sponsor submits offers and giveaways, edits or
 * withdraws them, the organisers review them, and each side is told what the other did.
 */

type Row = Record<string, any>;
const where = (row: Row, w: Row = {}) =>
  Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'not' in v ? row[k] !== v.not : row[k] === v));

class FakeSponsorPrisma {
  users: Row[] = [];
  sponsors: Row[] = [];
  offers: Row[] = [];
  giveaways: Row[] = [];
  audits: Row[] = [];
  /** Runs just before an update/delete lands: lets a test slip an admin decision in between (a race). */
  beforeWrite: (() => void) | null = null;

  addSponsor(status = 'approved', userStatus = 'ACTIVE') {
    const user = { id: randomUUID(), role: 'SPONSOR', status: userStatus, firstName: 'Riya', lastName: 'Brand', email: 'riya@amrit.example', phone: '9876543210' };
    const sponsor = {
      id: randomUUID(), userId: user.id, brandName: 'Amrit Waters', industry: 'Beverages', tierInterest: 'Hydration Partner', budgetBand: '₹10L - ₹25L',
      brandWebsite: 'https://amrit.example', proposalDeliverables: 'Branding at all water stations', status, submittedAt: new Date(),
    };
    this.users.push(user);
    this.sponsors.push(sponsor);
    return { user, sponsor };
  }

  private table(rows: () => Row[], set: (r: Row[]) => void, withSponsor = false) {
    const out = (r: Row | undefined) => (r ? { ...r, ...(withSponsor ? { sponsor: this.sponsorOf(r.sponsorId) } : {}) } : null);
    return {
      create: async ({ data }: any) => {
        const r = { id: randomUUID(), status: 'PENDING', adminNote: null, reviewedById: null, reviewedAt: null, isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
        rows().push(r);
        return { ...r };
      },
      findUnique: async ({ where: w }: any) => out(rows().find((r) => r.id === w.id)),
      findUniqueOrThrow: async ({ where: w }: any) => {
        const r = rows().find((x) => x.id === w.id);
        if (!r) throw new Error('not found');
        return { ...r };
      },
      findMany: async ({ where: w }: any = {}) => rows().filter((r) => where(r, w)).map((r) => out(r)),
      update: async ({ where: w, data }: any) => {
        this.beforeWrite?.();
        const r = rows().find((x) => x.id === w.id);
        if (!r) throw new Error('not found');
        return { ...Object.assign(r, data, { updatedAt: new Date() }) };
      },
      updateMany: async ({ where: w, data }: any) => {
        this.beforeWrite?.();
        const hits = rows().filter((r) => where(r, w));
        for (const r of hits) Object.assign(r, data, { updatedAt: new Date() });
        return { count: hits.length };
      },
      delete: async ({ where: w }: any) => {
        const r = rows().find((x) => x.id === w.id);
        set(rows().filter((x) => x.id !== w.id));
        return r;
      },
      deleteMany: async ({ where: w }: any) => {
        this.beforeWrite?.();
        const before = rows().length;
        set(rows().filter((r) => !where(r, w)));
        return { count: before - rows().length };
      },
    };
  }

  private sponsorOf(id: string) {
    const s = this.sponsors.find((x) => x.id === id)!;
    const u = this.users.find((x) => x.id === s.userId)!;
    return { ...s, user: u };
  }

  sponsorOffer = this.table(() => this.offers, (r) => (this.offers = r), true);
  sponsorGiveaway = this.table(() => this.giveaways, (r) => (this.giveaways = r), true);

  user = {
    findUnique: async ({ where: w }: any) => {
      const u = this.users.find((x) => x.id === w.id);
      if (!u) return null;
      return { ...u, sponsorProfile: this.sponsors.find((s) => s.userId === u.id) ?? null, vendorProfile: null, tourismProfile: null };
    },
    update: async ({ where: w, data }: any) => ({ ...Object.assign(this.users.find((u) => u.id === w.id)!, data) }),
  };
  sponsorProfile = {
    update: async ({ where: w, data }: any) => {
      const s = this.sponsors.find((x) => x.userId === w.userId)!;
      for (const [k, v] of Object.entries(data)) if (v !== undefined) s[k] = v;
      return { ...s };
    },
  };
  auditLog = { create: async ({ data }: any) => (this.audits.push(data), data) };
  $transaction = async (fn: (tx: this) => Promise<any>) => fn(this);
}

const staff = { id: randomUUID(), email: 'admin@rajgir.example', role: 'SUPER_ADMIN' } as any;
const setup = (status = 'approved', userStatus = 'ACTIVE') => {
  const db = new FakeSponsorPrisma();
  const bell = new FakeNotifications();
  const portal = new GroupOpsService(db as unknown as PrismaService, {} as SupabaseService, bell.asService());
  const admin = new AdminService(db as unknown as PrismaService, undefined, undefined, bell.asService());
  const { user, sponsor } = db.addSponsor(status, userStatus);
  return { db, bell, portal, admin, user, sponsor };
};
const offer = { title: 'Hydration at KM 10', offerCategory: 'Hydration & Nutrition', description: '2,000 electrolyte bottles and 4 coolers.', estimatedValue: '₹1,50,000' };
const giveaway = { title: 'Energy gel in kit bag', distributionChannel: 'KIT_BAG', quantity: '5000', targetAudience: 'All runners', description: 'One gel per runner kit.', couponCode: 'run10' };

describe('sponsor portal: offers', () => {
  it('a sponsor submits an offer; admins are told; it is listed only for that sponsor', async () => {
    const { db, bell, portal, user, sponsor } = setup();
    const made = await portal.createSponsorOffer(user.id, offer);
    assert.equal(made.status, 'PENDING');
    assert.equal(bell.admins.length, 1);
    assert.match(bell.admins[0].title, /Sponsor offer: Amrit Waters/);
    // Admins land on this sponsor's deal page, not a generic list.
    assert.equal(bell.admins[0].href, `/admin/sponsor-deals/${sponsor.id}`);

    const other = db.addSponsor();
    assert.equal((await portal.listSponsorSubmissions(user.id)).offers.length, 1);
    assert.equal((await portal.listSponsorSubmissions(other.user.id)).offers.length, 0);
    await assert.rejects(portal.updateSponsorOffer(other.user.id, made.id, { title: 'Hijack' }), NotFoundException);
    await assert.rejects(portal.deleteSponsorOffer(other.user.id, made.id), NotFoundException);
  });

  it('admin approves with a note: the sponsor is told, the offer is locked, and the decision is audited', async () => {
    const { db, bell, portal, admin, user } = setup();
    const made = await portal.createSponsorOffer(user.id, offer);
    await admin.reviewSponsorOffer(made.id, 'approve', 'Welcome aboard', staff);
    const told = bell.users.at(-1)!;
    assert.equal(told.userId, user.id);
    assert.equal(told.title, 'Sponsor offer approved');
    assert.match(told.message, /"Hydration at KM 10" was approved.*Note: Welcome aboard/);
    assert.equal(told.href, '/dashboard/sponsor/deliverables');
    assert.equal(db.audits.at(-1)!.action, 'SPONSOR_OFFER_APPROVED');

    await assert.rejects(portal.updateSponsorOffer(user.id, made.id, { title: 'Changed' }), BadRequestException);
    await assert.rejects(portal.deleteSponsorOffer(user.id, made.id), BadRequestException);
  });

  it('a rejected offer goes back to review when the sponsor edits it, and admins are told it was resubmitted', async () => {
    const { bell, portal, admin, user } = setup();
    const made = await portal.createSponsorOffer(user.id, offer);
    await admin.reviewSponsorOffer(made.id, 'reject', 'Too vague', staff);
    assert.equal(bell.users.at(-1)!.title, 'Sponsor offer not approved');
    const edited = await portal.updateSponsorOffer(user.id, made.id, { description: '2,000 bottles at KM 10 and KM 15, plus 4 coolers.' });
    assert.deepEqual([edited.status, edited.adminNote, edited.reviewedAt], ['PENDING', null, null]);
    assert.match(bell.admins.at(-1)!.title, /offer resubmitted/);
  });

  it('"discuss" keeps the offer editable without resetting it', async () => {
    const { bell, portal, admin, user } = setup();
    const made = await portal.createSponsorOffer(user.id, offer);
    await admin.reviewSponsorOffer(made.id, 'discuss', 'Can you add KM 15?', staff);
    assert.equal(bell.users.at(-1)!.title, "Sponsor offer: let's discuss");
    const edited = await portal.updateSponsorOffer(user.id, made.id, { title: 'Hydration at KM 10 and KM 15' });
    assert.deepEqual([edited.status, edited.adminNote], ['IN_DISCUSSION', 'Can you add KM 15?']);
  });

  it('an edit or withdrawal that races an approval never changes or removes the approved offer', async () => {
    const { db, portal, user } = setup();
    const made = await portal.createSponsorOffer(user.id, offer);
    const approveNow = () => {
      db.beforeWrite = null;
      db.offers.find((o) => o.id === made.id)!.status = 'APPROVED';
    };
    db.beforeWrite = approveNow;
    await assert.rejects(portal.updateSponsorOffer(user.id, made.id, { title: 'Sneaky change' }), ConflictException);
    assert.equal(db.offers[0].title, offer.title);

    const second = await portal.createSponsorOffer(user.id, { ...offer, title: 'Recovery zone' });
    db.beforeWrite = () => {
      db.beforeWrite = null;
      db.offers.find((o) => o.id === second.id)!.status = 'APPROVED';
    };
    await assert.rejects(portal.deleteSponsorOffer(user.id, second.id), ConflictException);
    assert.ok(db.offers.some((o) => o.id === second.id));
  });

  it('a sponsor withdraws a pending offer; admin deleting one tells the sponsor', async () => {
    const { db, bell, portal, admin, user } = setup();
    const a = await portal.createSponsorOffer(user.id, offer);
    assert.deepEqual(await portal.deleteSponsorOffer(user.id, a.id), { success: true });
    const b = await portal.createSponsorOffer(user.id, offer);
    await admin.deleteSponsorOffer(b.id, staff);
    assert.equal(db.offers.length, 0);
    assert.equal(bell.users.at(-1)!.title, 'Sponsor offer removed');
    assert.equal(db.audits.at(-1)!.action, 'DELETE_SPONSOR_OFFER');
  });
});

describe('sponsor portal: giveaways', () => {
  it('submit, approve, then only pause/resume; admins hear about pauses', async () => {
    const { bell, portal, admin, user } = setup();
    const made = await portal.createSponsorGiveaway(user.id, giveaway);
    assert.equal(made.couponCode, 'RUN10');
    assert.match(bell.admins.at(-1)!.title, /Sponsor giveaway: Amrit Waters/);
    await admin.reviewSponsorGiveaway(made.id, 'approve', undefined, true, staff);
    assert.equal(bell.users.at(-1)!.title, 'Sponsor giveaway approved');

    await assert.rejects(portal.updateSponsorGiveaway(user.id, made.id, { quantity: '9000' }), BadRequestException);
    const paused = await portal.updateSponsorGiveaway(user.id, made.id, { isActive: false });
    assert.equal(paused.isActive, false);
    assert.match(bell.admins.at(-1)!.title, /giveaway paused/);
    const before = bell.admins.length;
    await portal.updateSponsorGiveaway(user.id, made.id, { isActive: false }); // no change, no alert
    assert.equal(bell.admins.length, before);
    await assert.rejects(portal.deleteSponsorGiveaway(user.id, made.id), BadRequestException);
  });

  it('a rejected giveaway is resubmitted by editing it; a racing approval is never overwritten', async () => {
    const { db, portal, admin, user } = setup();
    const made = await portal.createSponsorGiveaway(user.id, giveaway);
    await admin.reviewSponsorGiveaway(made.id, 'reject', 'Coupon unclear', undefined, staff);
    assert.equal((await portal.updateSponsorGiveaway(user.id, made.id, { couponCode: 'gel15' })).status, 'PENDING');

    db.beforeWrite = () => {
      db.beforeWrite = null;
      db.giveaways[0].status = 'APPROVED';
    };
    await assert.rejects(portal.updateSponsorGiveaway(user.id, made.id, { quantity: '1' }), ConflictException);
    assert.equal(db.giveaways[0].quantity, '5000');
  });
});

describe('sponsor portal: who may use it', () => {
  it('rejected or suspended sponsors and other roles are refused; a pending sponsor may submit', async () => {
    await assert.rejects(setup('rejected').portal.createSponsorOffer(setup('rejected').user.id, offer), ForbiddenException);
    const rejected = setup('rejected');
    await assert.rejects(rejected.portal.listSponsorSubmissions(rejected.user.id), ForbiddenException);
    const suspended = setup('approved', 'SUSPENDED');
    await assert.rejects(suspended.portal.createSponsorGiveaway(suspended.user.id, giveaway), ForbiddenException);
    const { db, portal } = setup();
    const runner = { id: randomUUID(), role: 'RUNNER', status: 'ACTIVE', firstName: 'A', lastName: 'B', email: 'a@b.c', phone: null };
    db.users.push(runner);
    await assert.rejects(portal.listSponsorSubmissions(runner.id), ForbiddenException);
    const pending = setup('pending');
    assert.equal((await pending.portal.createSponsorOffer(pending.user.id, offer)).status, 'PENDING');
  });

  it('item ids that are not UUIDs are refused before reaching the database', async () => {
    await assert.rejects(new ParseUUIDPipe().transform('not-a-uuid', { type: 'param' }), BadRequestException);
  });

  it('offer and giveaway forms are validated', () => {
    const bad = (cls: any, body: object) => validateSync(plainToInstance(cls, body) as object, { whitelist: true, forbidNonWhitelisted: true }).length > 0;
    assert.ok(bad(CreateSponsorOfferDto, { ...offer, title: '' }));
    assert.ok(bad(CreateSponsorOfferDto, { ...offer, description: 'short' }));
    assert.ok(bad(CreateSponsorOfferDto, { ...offer, status: 'APPROVED' })); // a sponsor cannot approve their own offer
    assert.ok(!bad(CreateSponsorOfferDto, offer));
    assert.ok(bad(CreateSponsorGiveawayDto, { ...giveaway, title: 'x'.repeat(129) }));
    assert.ok(!bad(CreateSponsorGiveawayDto, giveaway));
  });
});

describe('sponsor portal: brand profile', () => {
  it('the approved proposal is locked; brand changes on an approved sponsor alert admins', async () => {
    const { bell, portal, user } = setup('approved');
    const base = { firstName: 'Riya', lastName: 'Brand' };
    await assert.rejects(portal.updatePartnerProfile(user.id, { ...base, proposalDeliverables: 'Everything for free' } as any), BadRequestException);
    // Sending the same proposal back (the form always sends it) is fine.
    await portal.updatePartnerProfile(user.id, { ...base, proposalDeliverables: 'Branding at all water stations' } as any);
    assert.equal(bell.admins.length, 0);
    await portal.updatePartnerProfile(user.id, { ...base, businessName: 'Amrit Waters India' } as any);
    assert.match(bell.admins.at(-1)!.title, /Sponsor brand details changed: Amrit Waters India/);
  });

  it('a sponsor still under review may change the proposal freely', async () => {
    const { bell, portal, user, db } = setup('pending');
    await portal.updatePartnerProfile(user.id, { firstName: 'Riya', lastName: 'Brand', proposalDeliverables: 'Water stations and recovery zone' } as any);
    assert.equal(db.sponsors[0].proposalDeliverables, 'Water stations and recovery zone');
    assert.equal(bell.admins.length, 0);
  });
});
