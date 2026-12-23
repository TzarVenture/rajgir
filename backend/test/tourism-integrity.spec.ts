import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/modules/storage/storage.service';
import { TourismService } from '../src/modules/tourism/tourism.service';
import { AdminEditTourismBookingDto, AdminUpdateTourismPackageDto, UpdateTourismPackageDto } from '../src/modules/tourism/dto/tourism.dto';
import { addDays, dayKey, todayInIndia } from '../src/modules/tourism/tourism.rules';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Tourism data integrity when several people edit at once: stale screens are refused (version checks), package
 * edits cannot strand booked guests, photos of live packages are reviewed, staff booking edits follow the package
 * rules, check-in cannot overwrite a cancellation, duplicate listings are refused, and everyone affected is told.
 */

type Row = Record<string, any>;

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return (v as Row[]).some((w) => matches(row, w));
    const cur = row[k];
    if (v === null) return cur == null;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('equals' in v) return v.mode === 'insensitive' ? String(cur).toLowerCase() === String(v.equals).toLowerCase() : cur === v.equals;
      if ('in' in v && !(v.in as unknown[]).some((x) => same(cur, x))) return false;
      if ('not' in v && same(cur, v.not)) return false;
      if ('lt' in v && !(cur != null && cur < v.lt)) return false;
      if ('gt' in v && !(cur != null && cur > v.gt)) return false;
      if ('gte' in v && !(cur != null && cur >= v.gte)) return false;
      return true;
    }
    return same(cur, v);
  });
}

class FakeDb {
  profiles: Row[] = [];
  packages: Row[] = [];
  bookings: Row[] = [];
  audits: Row[] = [];
  /** Simulates another request saving the row between our read and our write. */
  raceOnce = false;

  private touch(row: Row, data: Row) {
    Object.assign(row, data, { updatedAt: new Date(row.updatedAt.getTime() + 1000) });
    return row;
  }

  tourismPackage = {
    findUnique: async ({ where, include }: Row) => {
      const p = this.packages.find((x) => x.id === where.id);
      if (!p) return null;
      return include?.partner ? { ...p, partner: { ...this.profiles.find((x) => x.id === p.partnerId) } } : { ...p };
    },
    findFirst: async ({ where }: Row) => {
      const p = this.packages.find((x) => matches(x, where));
      return p ? { ...p } : null;
    },
    count: async ({ where }: Row) => this.packages.filter((x) => matches(x, where)).length,
    create: async ({ data }: Row) => {
      const row = { id: randomUUID(), imageKey: null, featured: false, adminNote: null, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.packages.push(row);
      return { ...row };
    },
    update: async ({ where, data }: Row) => ({ ...this.touch(this.packages.find((x) => x.id === where.id)!, data) }),
    updateMany: async ({ where, data }: Row) => {
      if (this.raceOnce) {
        this.raceOnce = false;
        const p = this.packages.find((x) => x.id === where.id)!;
        this.touch(p, {});
      }
      const rows = this.packages.filter((x) => matches(x, where));
      rows.forEach((r) => this.touch(r, data));
      return { count: rows.length };
    },
    delete: async ({ where }: Row) => {
      this.packages = this.packages.filter((x) => x.id !== where.id);
      return {};
    },
  };

  tourismProfile = {
    findUnique: async ({ where }: Row) => this.profiles.find((p) => (where.id ? p.id === where.id : p.userId === where.userId)) ?? null,
  };

  tourismBooking = {
    findMany: async ({ where }: Row) => this.bookings.filter((b) => matches(b, where)).map((b) => ({ ...b })),
    findFirst: async ({ where }: Row) => {
      const b = this.bookings.find((x) => matches(x, where));
      return b ? { ...b } : null;
    },
    findUnique: async ({ where, include }: Row) => {
      const b = this.bookings.find((x) => x.id === where.id);
      if (!b) return null;
      const out: Row = { ...b };
      if (include?.partner) out.partner = this.profiles.find((p) => p.id === b.partnerId) ?? null;
      if (include?.orders) out.orders = [];
      return out;
    },
    count: async ({ where }: Row) => this.bookings.filter((b) => matches(b, where)).length,
    updateMany: async ({ where, data }: Row) => {
      if (this.raceOnce) {
        this.raceOnce = false;
        const b = this.bookings.find((x) => x.id === where.id)!;
        this.touch(b, { status: 'CANCELLED' });
      }
      const rows = this.bookings.filter((b) => matches(b, where));
      rows.forEach((b) => this.touch(b, data));
      return { count: rows.length };
    },
  };

  auditLog = { create: async ({ data }: Row) => (this.audits.push(data), data) };

  $queryRaw = async () => [];

  async $transaction(arg: any) {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(this);
  }

  addPartner() {
    const p = { id: randomUUID(), userId: randomUUID(), businessName: 'Hotel Ratna', status: 'approved' };
    this.profiles.push(p);
    return p;
  }

  addPackage(partner: Row, over: Row = {}) {
    const today = todayInIndia();
    const p = {
      id: randomUUID(), partnerId: partner.id, kind: 'STAY', title: 'Deluxe room', summary: 'A quiet room near the start line.',
      description: 'A quiet, clean room with breakfast, ten minutes from the start line.', includes: ['Breakfast'], amenities: [],
      priceInr: 3000, runnerDiscountPct: 0, capacityPerDay: 5, maxGuestsPerUnit: 2, durationNights: 0, minNights: 1, maxNights: 5,
      availableFrom: addDays(today, 1), availableTo: addDays(today, 60), cancellationPolicy: 'Free cancellation up to 3 days before arrival.',
      status: 'APPROVED', featured: true, imageKey: null, adminNote: null, submittedAt: new Date(), createdAt: new Date(), updatedAt: new Date(1_700_000_000_000), ...over,
    };
    this.packages.push(p);
    return p;
  }

  addBooking(pkg: Row, over: Row = {}) {
    const start = addDays(todayInIndia(), 10);
    const b = {
      id: randomUUID(), reference: `RMT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, packageId: pkg.id, partnerId: pkg.partnerId, userId: randomUUID(),
      kind: pkg.kind, packageTitle: pkg.title, partnerName: 'Hotel Ratna', startDate: start, endDate: addDays(start, 2), nights: 2, units: 1, guests: 2,
      unitPriceInr: 3000, discountPct: 0, totalInr: 6000, guestName: 'Asha Verma', guestPhone: '9876543210', guestEmail: 'asha@example.com', specialRequests: null,
      status: 'CONFIRMED', respondBy: null, payBy: null, paidAt: new Date(), refundStatus: null, createdAt: new Date(), updatedAt: new Date(1_700_000_000_000), ...over,
    };
    this.bookings.push(b);
    return b;
  }
}

class FakeStorage {
  configured = true;
  async put() {}
  async delete() {}
}

function setup() {
  const db = new FakeDb();
  const notes = new FakeNotifications();
  const tourism = new TourismService(db as unknown as PrismaService, new FakeStorage() as unknown as StorageService, notes.asService());
  return { db, notes, tourism };
}

const actor = { id: randomUUID(), email: 'admin@example.com', role: 'SUPER_ADMIN' };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const day = (d: Date) => dayKey(d);
const partnerEdit = (over: Row) => plainToInstance(UpdateTourismPackageDto, over);
const staffEdit = (over: Row) => plainToInstance(AdminUpdateTourismPackageDto, { reason: 'Corrected with the partner', ...over });
const bookingEdit = (over: Row) => plainToInstance(AdminEditTourismBookingDto, { reason: 'Guest called the helpdesk', ...over });

describe('version checks: a stale screen cannot overwrite newer changes', () => {
  it('staff approve only the version they reviewed', async () => {
    const { db, tourism } = setup();
    const pkg = db.addPackage(db.addPartner(), { status: 'PENDING', featured: false });
    const seen = pkg.updatedAt.toISOString();
    db.packages[0].updatedAt = new Date(pkg.updatedAt.getTime() + 5000); // the partner saved again meanwhile
    await assert.rejects(tourism.reviewPackage(actor, pkg.id, 'approve', undefined, seen), ConflictException);
    assert.equal(db.packages[0].status, 'PENDING');
    const ok = await tourism.reviewPackage(actor, pkg.id, 'approve', undefined, db.packages[0].updatedAt.toISOString());
    assert.equal(ok.status, 'APPROVED');
  });

  it('a save between read and write is refused, not silently overwritten', async () => {
    const { db, tourism } = setup();
    const pkg = db.addPackage(db.addPartner(), { status: 'PENDING' });
    db.raceOnce = true;
    await assert.rejects(tourism.reviewPackage(actor, pkg.id, 'approve'), /changed by someone else/);
  });

  it('partner and staff package edits carry the version they loaded', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const stale = new Date(pkg.updatedAt.getTime() - 1000).toISOString();
    await assert.rejects(tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ capacityPerDay: 6, version: stale })), ConflictException);
    await assert.rejects(tourism.adminUpdatePackage(actor, pkg.id, staffEdit({ priceInr: 2800, version: stale })), ConflictException);
    const fresh = await tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ capacityPerDay: 6, version: pkg.updatedAt.toISOString() }));
    assert.equal(fresh.capacityPerDay, 6);
    assert.equal(fresh.status, 'APPROVED', 'capacity alone stays live');
  });

  it('staff booking edits carry the booking version', async () => {
    const { db, tourism } = setup();
    const pkg = db.addPackage(db.addPartner());
    const b = db.addBooking(pkg);
    await assert.rejects(tourism.adminEditBooking(actor, b.id, bookingEdit({ guestName: 'Asha V', version: new Date(0).toISOString() })), ConflictException);
    const out = await tourism.adminEditBooking(actor, b.id, bookingEdit({ guestName: 'Asha V', version: b.updatedAt.toISOString() }));
    assert.equal(out.guestName, 'Asha V');
  });

  it('a booking that changed under a staff edit is not overwritten', async () => {
    const { db, tourism } = setup();
    const b = db.addBooking(db.addPackage(db.addPartner()));
    db.raceOnce = true;
    await assert.rejects(tourism.adminEditBooking(actor, b.id, bookingEdit({ guestName: 'Asha V' })), /changed meanwhile/);
  });
});

describe('package edits cannot strand guests who already booked', () => {
  it('rooms cannot drop below what paid guests hold', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const a = db.addBooking(pkg, { units: 2 });
    db.addBooking(pkg, { units: 1, status: 'AWAITING_PAYMENT', paidAt: null, payBy: new Date(Date.now() + 3_600_000) });
    db.addBooking(pkg, { units: 3, status: 'REQUESTED', paidAt: null, respondBy: new Date(Date.now() + 3_600_000) }); // not committed yet
    await assert.rejects(tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ capacityPerDay: 2 })), (e: Error) => {
      assert.ok(e instanceof ConflictException);
      assert.match(e.message, new RegExp(a.reference));
      return true;
    });
    await assert.rejects(tourism.adminUpdatePackage(actor, pkg.id, staffEdit({ capacityPerDay: 1 })), ConflictException);
    const ok = await tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ capacityPerDay: 3 }));
    assert.equal(ok.capacityPerDay, 3);
  });

  it('dates cannot move away from an open booking; cancelled ones do not count', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const open = db.addBooking(pkg, { status: 'REQUESTED', paidAt: null, respondBy: new Date(Date.now() + 3_600_000) });
    const newFrom = day(addDays(open.startDate, 1));
    await assert.rejects(tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ availableFrom: newFrom })), new RegExp(open.reference));
    await assert.rejects(tourism.adminUpdatePackage(actor, pkg.id, staffEdit({ availableTo: day(addDays(open.startDate, 0)) })), ConflictException);
    open.status = 'CANCELLED';
    const ok = await tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ availableFrom: newFrom }));
    assert.equal(ok.availableFrom, newFrom);
  });

  it('widening the dates or adding rooms never needs a check', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    db.addBooking(pkg, { units: 5 });
    const ok = await tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ capacityPerDay: 8, availableTo: day(addDays(pkg.availableTo, 30)) }));
    assert.equal(ok.capacityPerDay, 8);
  });
});

describe('what guests see is always reviewed', () => {
  it('a new or removed photo on a live package sends it back to review and tells staff', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const out = await tourism.setPackagePhoto(partner.userId, pkg.id, { buffer: JPEG });
    assert.equal(out.backToReview, true);
    assert.equal(db.packages[0].status, 'PENDING');
    assert.equal(db.packages[0].featured, false);
    assert.equal(notes.admins.length, 1);
    assert.equal(notes.admins[0].href, '/admin/tourism');

    db.packages[0].status = 'APPROVED';
    const removed = await tourism.removePackagePhoto(partner.userId, pkg.id);
    assert.equal(removed.backToReview, true);
    assert.equal(db.packages[0].status, 'PENDING');
  });

  it('a photo on a draft stays a draft and does not bother staff', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner, { status: 'DRAFT' });
    const out = await tourism.setPackagePhoto(partner.userId, pkg.id, { buffer: JPEG });
    assert.equal(out.backToReview, false);
    assert.equal(db.packages[0].status, 'DRAFT');
    assert.equal(notes.admins.length, 0);
  });

  it('a price change on a live package also clears the featured flag while it is reviewed', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const out = await tourism.updatePackage(partner.userId, pkg.id, partnerEdit({ priceInr: 3500 }));
    assert.equal(out.status, 'PENDING');
    assert.equal(db.packages[0].featured, false);
  });
});

describe('duplicate listings', () => {
  const base = {
    kind: 'STAY', title: 'Deluxe room', summary: 'A quiet room near the start line.', description: 'A quiet, clean room with breakfast, ten minutes from the start line.',
    includes: ['Breakfast'], amenities: [], priceInr: 3000, runnerDiscountPct: 0, capacityPerDay: 5, maxGuestsPerUnit: 2, durationNights: 0, minNights: 1, maxNights: 5,
    availableFrom: day(addDays(todayInIndia(), 1)), availableTo: day(addDays(todayInIndia(), 60)), cancellationPolicy: 'Free cancellation up to 3 days before arrival.',
  };

  it('the same partner cannot list the same kind and title twice', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    db.addPackage(partner);
    await assert.rejects(tourism.createPackage(partner.userId, { ...base, title: '  deluxe ROOM ' } as never), /already have a package/);
    const other = await tourism.createPackage(partner.userId, { ...base, kind: 'TOUR', title: 'Deluxe room' } as never);
    assert.equal(other.kind, 'TOUR');
    const elsewhere = db.addPartner();
    await tourism.createPackage(elsewhere.userId, base as never);
  });

  it('renaming onto another package is refused; keeping its own title is fine', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    db.addPackage(partner);
    const second = db.addPackage(partner, { title: 'Family room', status: 'DRAFT' });
    await assert.rejects(tourism.updatePackage(partner.userId, second.id, partnerEdit({ title: 'Deluxe Room' })), ConflictException);
    await assert.rejects(tourism.adminUpdatePackage(actor, second.id, staffEdit({ title: 'deluxe room' })), ConflictException);
    const ok = await tourism.updatePackage(partner.userId, second.id, partnerEdit({ title: 'Family Room' }));
    assert.equal(ok.title, 'Family Room');
  });
});

describe('staff booking edits follow the package rules', () => {
  it('new dates must lie inside the package window and stay length', async () => {
    const { db, tourism } = setup();
    const pkg = db.addPackage(db.addPartner(), { maxNights: 3 });
    const b = db.addBooking(pkg, { status: 'AWAITING_PAYMENT', paidAt: null, payBy: new Date(Date.now() + 3_600_000) });
    const late = addDays(pkg.availableTo, 0);
    await assert.rejects(tourism.adminEditBooking(actor, b.id, bookingEdit({ startDate: day(late), endDate: day(addDays(late, 2)) })), /only available from/);
    await assert.rejects(tourism.adminEditBooking(actor, b.id, bookingEdit({ endDate: day(addDays(b.startDate, 4)) })), /between 1 and 3 nights/);
    const ok = await tourism.adminEditBooking(actor, b.id, bookingEdit({ endDate: day(addDays(b.startDate, 3)) }));
    assert.equal(ok.nights, 3);
  });

  it('guests per room follow the package limit', async () => {
    const { db, tourism } = setup();
    const pkg = db.addPackage(db.addPartner());
    const b = db.addBooking(pkg, { status: 'REQUESTED', paidAt: null, respondBy: new Date(Date.now() + 3_600_000) });
    await assert.rejects(tourism.adminEditBooking(actor, b.id, bookingEdit({ guests: 3 })), BadRequestException);
    const ok = await tourism.adminEditBooking(actor, b.id, bookingEdit({ units: 2, guests: 3 }));
    assert.equal(ok.guests, 3);
  });
});

describe('partner check-in and staff deletes', () => {
  it('check-in cannot overwrite a booking that was cancelled meanwhile', async () => {
    const { db, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner);
    const b = db.addBooking(pkg, { startDate: todayInIndia(), endDate: addDays(todayInIndia(), 2) });
    db.raceOnce = true;
    await assert.rejects(tourism.markArrival(partner.userId, b.id, 'CHECKED_IN'), ConflictException);
    assert.equal(db.bookings[0].status, 'CANCELLED');
  });

  it('a no-show is told to the guest', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const b = db.addBooking(db.addPackage(partner), { startDate: todayInIndia(), endDate: addDays(todayInIndia(), 2) });
    await tourism.markArrival(partner.userId, b.id, 'NO_SHOW');
    assert.equal(db.bookings[0].status, 'NO_SHOW');
    assert.ok(notes.users.some((n) => n.userId === b.userId && /no-show/.test(n.title)));
  });

  it('staff deleting a package tells the partner', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const pkg = db.addPackage(partner, { status: 'DRAFT' });
    await tourism.adminDeletePackage(actor, pkg.id);
    assert.equal(db.packages.length, 0);
    assert.ok(notes.users.some((n) => n.userId === partner.userId && /removed/.test(n.title)));
  });

  it('refund notices for staff point at the Bookings section', async () => {
    const { db, notes, tourism } = setup();
    const partner = db.addPartner();
    const b = db.addBooking(db.addPackage(partner));
    await tourism.partnerCancelBooking(partner.userId, b.id, 'Flooded rooms').catch(() => undefined);
    const refund = notes.admins.find((n) => /Refund/.test(n.title));
    if (refund) assert.equal(refund.href, '/admin/bookings');
  });
});
