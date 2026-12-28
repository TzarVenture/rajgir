import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/modules/storage/storage.service';
import { TourismService } from '../src/modules/tourism/tourism.service';
import { TourismPartnerService } from '../src/modules/tourism/tourism-partner.service';
import { TourismDeadlinesService } from '../src/modules/tourism/tourism-deadlines.service';
import { AdminEditTourismBookingDto, CreateTourismPackageDto, UpdateTourismPartnerDetailsDto } from '../src/modules/tourism/dto/tourism.dto';
import {
  START_LINE,
  addDays,
  canReview,
  cleanAmenities,
  distanceFromStart,
  distanceKm,
  locationProblem,
  parseDay,
  reviewerName,
  todayInIndia,
} from '../src/modules/tourism/tourism.rules';
import { bookingGuestView, partnerPublicView } from '../src/modules/tourism/tourism.views';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Tourism additions: deadline timer (expiry notices and reminders), staff edits of bookings, partner verification
 * documents, guest reviews, amenities and map distance. Runs on a small in-memory database.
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
      if ('not' in v && same(cur, v.not)) return false;
      if ('lt' in v && !(cur != null && cur < v.lt)) return false;
      if ('lte' in v && !(cur != null && cur <= v.lte)) return false;
      if ('gt' in v && !(cur != null && cur > v.gt)) return false;
      if ('gte' in v && !(cur != null && cur >= v.gte)) return false;
      return true;
    }
    return same(cur, v);
  });
}

class FakeTourismPrisma {
  profiles: Row[] = [];
  bookings: Row[] = [];
  packages: Row[] = [];
  reviews: Row[] = [];
  replies: Row[] = [];
  documents: Row[] = [];
  audits: Row[] = [];

  private withBooking(b: Row, include?: Row) {
    if (!b) return b;
    const out: Row = { ...b };
    if (include?.partner) out.partner = this.profiles.find((p) => p.id === b.partnerId) ?? null;
    if (include?.review) out.review = this.reviews.find((r) => r.bookingId === b.id) ?? null;
    if (include?.orders) out.orders = [];
    if (include?.package) out.package = this.packages.find((p) => p.id === b.packageId) ?? null;
    return out;
  }

  private withProfile(p: Row, include?: Row) {
    if (!p) return p ?? null;
    return include?.documents ? { ...p, documents: this.documents.filter((d) => d.partnerId === p.id) } : { ...p };
  }

  tourismBooking = {
    findMany: async ({ where, include, take }: Row) => this.bookings.filter((b) => matches(b, where)).slice(0, take ?? 1000).map((b) => this.withBooking(b, include)),
    findFirst: async ({ where, include }: Row) => this.withBooking(this.bookings.find((b) => matches(b, where))!, include) ?? null,
    findUnique: async ({ where, include }: Row) => this.withBooking(this.bookings.find((b) => b.id === where.id)!, include) ?? null,
    updateMany: async ({ where, data }: Row) => {
      const rows = this.bookings.filter((b) => matches(b, where));
      rows.forEach((b) => Object.assign(b, data));
      return { count: rows.length };
    },
  };

  tourismPackage = {
    findUnique: async ({ where }: Row) => this.packages.find((p) => p.id === where.id) ?? null,
  };

  tourismProfile = {
    findUnique: async ({ where, include }: Row) => this.withProfile(this.profiles.find((p) => (where.id ? p.id === where.id : p.userId === where.userId))!, include),
    update: async ({ where, data }: Row) => Object.assign(this.profiles.find((p) => p.id === where.id)!, data),
  };

  tourismPartnerDocument = {
    create: async ({ data }: Row) => {
      const row = { id: randomUUID(), uploadedAt: new Date(), ...data };
      this.documents.push(row);
      return row;
    },
    findFirst: async ({ where }: Row) => {
      const d = this.documents.find((x) => matches(x, where));
      return d ? { ...d, partner: this.profiles.find((p) => p.id === d.partnerId) } : null;
    },
    delete: async ({ where }: Row) => {
      this.documents = this.documents.filter((d) => d.id !== where.id);
      return {};
    },
  };

  tourismReview = {
    create: async ({ data }: Row) => {
      const row = { id: randomUUID(), hidden: false, hiddenReason: null, partnerReply: null, partnerRepliedAt: null, createdAt: new Date(), updatedAt: new Date(), comment: null, ...data };
      this.reviews.push(row);
      return row;
    },
    update: async ({ where, data }: Row) => Object.assign(this.reviews.find((r) => r.id === where.id)!, data, { updatedAt: new Date() }),
    findFirst: async ({ where }: Row) => {
      const r = this.reviews.find((x) => matches(x, where));
      return r ? { ...r } : null;
    },
    findUnique: async ({ where, include }: Row) => {
      const r = this.reviews.find((x) => x.id === where.id);
      if (!r) return null;
      const out: Row = { ...r, booking: this.bookings.find((b) => b.id === r.bookingId) ?? null };
      if (include?.partner) out.partner = this.profiles.find((p) => p.id === r.partnerId) ?? null;
      if (include?._count) out._count = { replies: this.replies.filter((x) => x.reviewId === r.id).length };
      return out;
    },
  };

  tourismReviewReply = {
    findFirst: async ({ where }: Row) => {
      const rows = this.replies.filter((x) => matches(x, where));
      return rows.length ? { ...rows[rows.length - 1] } : null;
    },
    create: async ({ data }: Row) => {
      const row = { id: randomUUID(), editedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.replies.push(row);
      return row;
    },
  };

  auditLog = { create: async ({ data }: Row) => (this.audits.push(data), data) };

  $queryRaw = async () => [];

  async $transaction(arg: any) {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(this);
  }

  addPartner(over: Row = {}) {
    const p = {
      id: randomUUID(), userId: randomUUID(), businessName: 'Hotel Ratna', serviceType: 'Hotel / Resort', location: 'Rajgir', distanceFromStartLine: null,
      inventoryCapacity: '20 rooms', discountOffering: null, status: 'approved', submittedAt: new Date(), latitude: null, longitude: null, amenities: [],
      verificationRequestedAt: null, verifiedAt: null, verificationNote: null, ...over,
    };
    this.profiles.push(p);
    return p;
  }

  addBooking(partner: Row, over: Row = {}) {
    const start = addDays(todayInIndia(), 10);
    const b = {
      id: randomUUID(), reference: `RMT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, packageId: null, partnerId: partner.id, userId: randomUUID(),
      kind: 'STAY', packageTitle: 'Deluxe room', partnerName: partner.businessName, startDate: start, endDate: addDays(start, 2), nights: 2, units: 1, guests: 2,
      unitPriceInr: 3000, discountPct: 0, totalInr: 6000, guestName: 'Asha Verma', guestPhone: '9876543210', guestEmail: 'asha@example.com', specialRequests: null,
      status: 'REQUESTED', respondBy: new Date(Date.now() + 3_600_000), acceptedAt: null, payBy: null, paidAt: null, partnerNote: null, cancelledAt: null,
      cancelledBy: null, cancelReason: null, refundStatus: null, respondReminderAt: null, payReminderAt: null, createdAt: new Date(), updatedAt: new Date(), ...over,
    };
    this.bookings.push(b);
    return b;
  }
}

class FakeStorage {
  privateConfigured = true;
  configured = true;
  files = new Map<string, Buffer>();
  async put(_b: string, key: string, body: Buffer) {
    this.files.set(key, body);
  }
  async delete(_b: string, key: string) {
    this.files.delete(key);
  }
  async get(_b: string, key: string) {
    const body = this.files.get(key);
    return body ? { body, contentType: 'application/pdf' } : null;
  }
}

function setup() {
  const db = new FakeTourismPrisma();
  const notes = new FakeNotifications();
  const storage = new FakeStorage();
  const prisma = db as unknown as PrismaService;
  const store = storage as unknown as StorageService;
  return {
    db,
    notes,
    storage,
    tourism: new TourismService(prisma, store, notes.asService()),
    partners: new TourismPartnerService(prisma, store, notes.asService()),
  };
}

const actor = { id: randomUUID(), email: 'admin@example.com', role: 'SUPER_ADMIN' };
const PDF = Buffer.from('%PDF-1.4 test document');

describe('tourism rules: amenities, location, reviews', () => {
  it('keeps only known amenities, once, in a fixed order', () => {
    assert.deepEqual(cleanAmenities(['WIFI', 'AC', 'WIFI', 'JACUZZI']), ['AC', 'WIFI']);
    assert.deepEqual(cleanAmenities(undefined), []);
  });

  it('accepts a pin near Rajgir and rejects swapped or partial coordinates', () => {
    assert.equal(locationProblem(25.03, 85.42), null);
    assert.equal(locationProblem(null, null), null);
    assert.match(locationProblem(85.42, 25.03)!, /not near Rajgir/);
    assert.match(locationProblem(25.03, null)!, /both/);
  });

  it('computes straight-line distance from the start line', () => {
    assert.equal(distanceKm(START_LINE, START_LINE), 0);
    const km = distanceFromStart({ latitude: 25.0302, longitude: 85.4207 })!;
    assert.ok(km > 2 && km < 5, `expected a few km, got ${km}`);
    assert.equal(distanceFromStart({ latitude: null, longitude: null }), null);
  });

  it('allows a review only after the stay has happened', () => {
    const today = parseDay('2027-11-25')!;
    assert.equal(canReview({ status: 'CHECKED_IN', endDate: parseDay('2027-11-30')! }, today), true);
    assert.equal(canReview({ status: 'CONFIRMED', endDate: parseDay('2027-11-24')! }, today), true);
    assert.equal(canReview({ status: 'CONFIRMED', endDate: parseDay('2027-11-26')! }, today), false);
    assert.equal(canReview({ status: 'CANCELLED', endDate: parseDay('2027-11-20')! }, today), false);
  });

  it('shows reviewers as first name and initial', () => {
    assert.equal(reviewerName('Asha Kumari Verma'), 'Asha V.');
    assert.equal(reviewerName('Ravi'), 'Ravi');
    assert.equal(reviewerName('  '), 'Guest');
  });

  it('validates amenities and location in the DTOs', () => {
    const bad = plainToInstance(UpdateTourismPartnerDetailsDto, { amenities: ['AC', 'POOL'], latitude: 'x' });
    assert.ok(validateSync(bad).length >= 2);
    const ok = plainToInstance(UpdateTourismPartnerDetailsDto, { amenities: ['AC'], latitude: 25.03, longitude: 85.42 });
    assert.equal(validateSync(ok).length, 0);
    const pkg = plainToInstance(CreateTourismPackageDto, { amenities: ['SPA'] });
    assert.ok(validateSync(pkg).some((e) => e.property === 'amenities'));
  });

  it('public partner view carries distance, verified badge and amenities', () => {
    const db = new FakeTourismPrisma();
    const p = db.addPartner({ latitude: 25.0302, longitude: 85.4207, amenities: ['AC'], verifiedAt: new Date() });
    const v = partnerPublicView(p as any);
    assert.equal(v.verified, true);
    assert.deepEqual(v.amenities, ['AC']);
    assert.ok(v.distanceKm! > 0);
  });
});

describe('tourism deadline timer', () => {
  it('expires overdue requests and unpaid acceptances and tells both sides once', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const req = db.addBooking(partner, { respondBy: new Date(Date.now() - 60_000) });
    const unpaid = db.addBooking(partner, { status: 'AWAITING_PAYMENT', respondBy: null, acceptedAt: new Date(), payBy: new Date(Date.now() - 60_000) });
    const fresh = db.addBooking(partner, { respondBy: new Date(Date.now() + 48 * 3_600_000) });

    const first = await tourism.runDeadlines();
    assert.equal(first.expired, 2);
    assert.equal(req.status, 'EXPIRED');
    assert.equal(unpaid.status, 'EXPIRED');
    assert.equal(fresh.status, 'REQUESTED');
    const toGuest = notes.users.filter((n) => n.userId === req.userId);
    assert.equal(toGuest.length, 1);
    assert.match(toGuest[0].title, /expired/);
    assert.equal(notes.users.filter((n) => n.userId === partner.userId).length, 2);

    const again = await tourism.runDeadlines();
    assert.equal(again.expired, 0);
    assert.equal(notes.users.length, 4, 'no second notice');
  });

  it('reminds the partner to answer and the guest to pay, once each', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const req = db.addBooking(partner, { respondBy: new Date(Date.now() + 5 * 3_600_000) });
    const unpaid = db.addBooking(partner, { status: 'AWAITING_PAYMENT', acceptedAt: new Date(), payBy: new Date(Date.now() + 2 * 3_600_000) });
    db.addBooking(partner, { respondBy: new Date(Date.now() + 40 * 3_600_000) });

    assert.equal(await tourism.sendDeadlineReminders(), 2);
    assert.ok(req.respondReminderAt instanceof Date);
    assert.ok(unpaid.payReminderAt instanceof Date);
    assert.ok(notes.users.some((n) => n.userId === partner.userId && /Answer request/.test(n.title)));
    assert.ok(notes.users.some((n) => n.userId === unpaid.userId && /Pay for/.test(n.title)));
    assert.equal(await tourism.sendDeadlineReminders(), 0);
  });

  it('the timer skips a run while one is in progress and survives errors', async () => {
    let calls = 0;
    const fake = {
      runDeadlines: async () => {
        calls++;
        if (calls === 2) throw new Error('db down');
        await new Promise((r) => setTimeout(r, 10));
        return { expired: 0, reminded: 0 };
      },
    } as unknown as TourismService;
    const timer = new TourismDeadlinesService(fake);
    const [a, b] = await Promise.all([timer.tick(), timer.tick()]);
    assert.deepEqual(a, { expired: 0, reminded: 0 });
    assert.equal(b, null);
    assert.equal(await timer.tick(), null, 'error is caught');
    assert.ok(await timer.tick());
  });
});

describe('staff edit a booking', () => {
  const edit = (over: Row) => plainToInstance(AdminEditTourismBookingDto, { reason: 'Guest called the helpdesk', ...over });

  it('re-prices an unpaid stay and tells guest and partner', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const b = db.addBooking(partner, { status: 'AWAITING_PAYMENT', acceptedAt: new Date(), payBy: new Date(Date.now() + 3_600_000) });
    const out = await tourism.adminEditBooking(actor, b.id, edit({ unitPriceInr: 2500 }));
    assert.equal(out.totalInr, 5000);
    assert.equal(b.totalInr, 5000);
    assert.ok(db.audits.some((a) => a.action === 'TOURISM_BOOKING_EDITED' && /unit price: 3000 → 2500/.test(a.summary)));
    assert.ok(notes.users.some((n) => n.userId === b.userId && n.category === 'PAYMENT'));
    assert.ok(notes.users.some((n) => n.userId === partner.userId));
  });

  it('refuses to change the price or total of a paid booking, but can move its dates', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const b = db.addBooking(partner, { status: 'CONFIRMED', paidAt: new Date(), respondBy: null });
    await assert.rejects(tourism.adminEditBooking(actor, b.id, edit({ unitPriceInr: 1 })), BadRequestException);
    await assert.rejects(tourism.adminEditBooking(actor, b.id, edit({ units: 2 })), /paid total/);
    const start = addDays(b.startDate, 1);
    const moved = await tourism.adminEditBooking(actor, b.id, edit({ startDate: start.toISOString().slice(0, 10) }));
    assert.equal(moved.nights, 2);
    assert.equal(moved.totalInr, 6000);
  });

  it('checks free capacity when dates or rooms change', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = { id: randomUUID(), capacityPerDay: 2 };
    db.packages.push(pkg);
    const b = db.addBooking(partner, { packageId: pkg.id });
    db.addBooking(partner, { packageId: pkg.id, status: 'CONFIRMED', units: 2, respondBy: null });
    await assert.rejects(tourism.adminEditBooking(actor, b.id, edit({ units: 2 })), ConflictException);
  });

  it('only guest details change after check-in, and closed bookings are read-only', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const arrived = db.addBooking(partner, { status: 'CHECKED_IN' });
    await assert.rejects(tourism.adminEditBooking(actor, arrived.id, edit({ units: 2 })), /checked in/);
    const out = await tourism.adminEditBooking(actor, arrived.id, edit({ guestName: 'Asha V. Sharma' }));
    assert.equal(out.guestName, 'Asha V. Sharma');
    const closed = db.addBooking(partner, { status: 'CANCELLED' });
    await assert.rejects(tourism.adminEditBooking(actor, closed.id, edit({ guestName: 'X Y' })), /open bookings/);
  });
});

describe('partner verification documents', () => {
  it('uploads to the private bucket, requests verification, and staff verify with notices both ways', async () => {
    const { db, notes, partners, storage } = setup();
    const p = db.addPartner();
    await assert.rejects(partners.requestVerification(p.userId), /Upload at least one document/);
    await assert.rejects(partners.uploadDocument(p.userId, 'PASSPORT', { buffer: PDF }), /which document/);
    await assert.rejects(partners.uploadDocument(p.userId, 'GST', { buffer: Buffer.from('hello') }), /PDF, JPEG or PNG/);

    const details = await partners.uploadDocument(p.userId, 'GST', { buffer: PDF });
    assert.equal(details.verification.documents.length, 1);
    assert.equal(storage.files.size, 1);
    assert.ok([...storage.files.keys()][0].startsWith(`tourism-docs/${p.id}/gst-`));
    assert.equal((details.verification.documents[0] as Row).fileKey, undefined, 'storage key never leaves the API');

    const requested = await partners.requestVerification(p.userId);
    assert.equal(requested.verification.state, 'REQUESTED');
    assert.ok(notes.admins.some((n) => /Verification requested/.test(n.title)));

    await assert.rejects(partners.adminVerify(actor, p.id, { verified: false }), /what to fix/);
    await partners.adminVerify(actor, p.id, { verified: true });
    assert.ok(p.verifiedAt instanceof Date);
    assert.ok(notes.users.some((n) => n.userId === p.userId && /verified/.test(n.title)));

    const doc = await partners.adminDocument(p.id, db.documents[0].id);
    assert.match(doc.filename, /hotel_ratna-gst\.pdf/i);
    await assert.rejects(partners.removeDocument(p.userId, db.documents[0].id), ConflictException);
  });

  it('a new document after verification sends the partner back to review', async () => {
    const { db, partners } = setup();
    const p = db.addPartner({ verifiedAt: new Date() });
    db.documents.push({ id: randomUUID(), partnerId: p.id, docType: 'GST', fileKey: 'k', contentType: 'application/pdf', uploadedAt: new Date() });
    const out = await partners.uploadDocument(p.userId, 'TRADE_LICENCE', { buffer: PDF });
    assert.equal(out.verification.state, 'REQUESTED');
    assert.equal(p.verifiedAt, null);
  });

  it('stores amenities and a checked map pin', async () => {
    const { db, partners } = setup();
    const p = db.addPartner();
    const out = await partners.updateDetails(p.userId, { amenities: ['WIFI', 'AC', 'WIFI'], latitude: 25.0302123456, longitude: 85.4207 });
    assert.deepEqual(out.amenities, ['AC', 'WIFI']);
    assert.equal(out.latitude, 25.030212);
    await assert.rejects(partners.updateDetails(p.userId, { latitude: 85.42, longitude: 25.03 }), /not near Rajgir/);
    const cleared = await partners.updateDetails(p.userId, { latitude: null, longitude: null });
    assert.equal(cleared.distanceKm, null);
  });
});

describe('guest reviews', () => {
  it('only after the stay; one per booking (sending again edits it); partner can reply; staff can hide', async () => {
    const { db, notes, partners } = setup();
    const p = db.addPartner();
    const upcoming = db.addBooking(p, { status: 'CONFIRMED', packageId: randomUUID() });
    await assert.rejects(partners.writeReview(upcoming.userId, upcoming.id, { rating: 5 }), /once your stay/);

    const done = db.addBooking(p, { status: 'CHECKED_IN', packageId: randomUUID() });
    const r = await partners.writeReview(done.userId, done.id, { rating: 4, comment: ' Clean rooms ' });
    assert.equal(r.authorName, 'Asha V.');
    assert.equal(r.comment, 'Clean rooms');
    assert.ok(notes.users.some((n) => n.userId === p.userId && /4★/.test(n.title)));
    const again = await partners.writeReview(done.userId, done.id, { rating: 5 });
    assert.equal(again.rating, 5);
    assert.equal(db.reviews.length, 1);

    await assert.rejects(partners.writeReview(randomUUID(), done.id, { rating: 3 }), /not found/i);

    // The host answers in the review's conversation, badged as the host; the guest is told.
    const host = { id: p.userId, role: 'TOURISM_PARTNER', firstName: 'Ravi', lastName: 'Kumar' };
    const reply = await partners.addReply(host, r.id, ' Thank you! ');
    assert.equal(reply.body, 'Thank you!');
    assert.equal(reply.authorRole, 'OWNER');
    assert.equal(reply.authorName, 'Hotel Ratna');
    assert.ok(notes.users.some((n) => n.userId === done.userId && /replied/.test(n.title)));
    // A double click does not post the same reply twice.
    const twice = await partners.addReply(host, r.id, 'Thank you!');
    assert.equal(twice.id, reply.id);
    assert.equal(db.replies.length, 1);

    await assert.rejects(partners.adminSetReviewHidden(actor, r.id, true), /reason/);
    await partners.adminSetReviewHidden(actor, r.id, true, 'Contains a phone number');
    assert.equal(db.reviews[0].hidden, true);
    await assert.rejects(partners.writeReview(done.userId, done.id, { rating: 1 }), /removed/);
  });

  it('the guest booking view says when a review and a voucher are available', () => {
    const db = new FakeTourismPrisma();
    const p = db.addPartner();
    const b = db.addBooking(p, { status: 'CONFIRMED', packageId: randomUUID(), startDate: parseDay('2027-11-20')!, endDate: parseDay('2027-11-22')! });
    const before = bookingGuestView({ ...b, review: null } as any, parseDay('2027-11-21')!);
    assert.equal(before.canReview, false);
    assert.equal(before.hasVoucher, true);
    const after = bookingGuestView({ ...b, review: null } as any, parseDay('2027-11-22')!);
    assert.equal(after.canReview, true);
  });
});
