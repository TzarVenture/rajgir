import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BOOKING_STATUS,
  REVIEWED_FIELDS,
  addDays,
  dayKey,
  firstFullDay,
  googleMapsUrlProblem,
  holdsCapacity,
  istInstant,
  packageProblem,
  parseDay,
  quoteBooking,
  remainingByDay,
  todayInIndia,
  type PackageInput,
  type PackageTerms,
} from '../src/modules/tourism/tourism.rules';

const d = (s: string) => parseDay(s)!;
const today = d('2027-11-10');

const stay: PackageTerms = {
  kind: 'STAY',
  priceInr: 3000,
  runnerDiscountPct: 10,
  maxGuestsPerUnit: 2,
  durationNights: 0,
  minNights: 1,
  maxNights: 3,
  availableFrom: d('2027-11-18'),
  availableTo: d('2027-11-23'),
};

const validPackage: PackageInput = {
  kind: 'STAY',
  title: 'Deluxe room',
  summary: 'A room near the start line.',
  description: 'Air-conditioned double room with breakfast, 1 km from the Stupa.',
  includes: ['Breakfast'],
  priceInr: 3000,
  runnerDiscountPct: 10,
  capacityPerDay: 5,
  maxGuestsPerUnit: 2,
  durationNights: 0,
  minNights: 1,
  maxNights: 3,
  availableFrom: '2027-11-18',
  availableTo: '2027-11-23',
  cancellationPolicy: 'Free cancellation until 7 days before arrival.',
};

describe('tourism rules: dates', () => {
  it('parses only real calendar dates', () => {
    assert.equal(dayKey(d('2027-11-21')), '2027-11-21');
    assert.equal(parseDay('2027-02-30'), null);
    assert.equal(parseDay('21-11-2027'), null);
    assert.equal(parseDay(undefined), null);
  });

  it("today is India's date, not UTC's", () => {
    // 20 Nov 2027, 20:00 UTC is already 21 Nov in India (01:30 IST).
    assert.equal(dayKey(todayInIndia(new Date('2027-11-20T20:00:00Z'))), '2027-11-21');
    assert.equal(dayKey(todayInIndia(new Date('2027-11-20T18:00:00Z'))), '2027-11-20');
    assert.equal(istInstant(d('2027-11-21')).toISOString(), '2027-11-20T18:30:00.000Z');
  });
});

describe('tourism rules: quotes', () => {
  it('prices a stay as rooms x nights and applies the runner discount only to paid runners', () => {
    const r = quoteBooking(stay, { startDate: '2027-11-20', endDate: '2027-11-22', units: 2, guests: 3 }, { isRunner: true, today });
    assert.ok('quote' in r);
    const q = r.quote;
    assert.equal(q.nights, 2);
    assert.equal(q.subtotalInr, 3000 * 2 * 2);
    assert.equal(q.discountPct, 10);
    assert.equal(q.totalInr, 12000 - 1200);
    assert.deepEqual(q.days.map(dayKey), ['2027-11-20', '2027-11-21']);

    const notRunner = quoteBooking(stay, { startDate: '2027-11-20', endDate: '2027-11-22', units: 2, guests: 3 }, { isRunner: false, today });
    assert.ok('quote' in notRunner);
    assert.equal(notRunner.quote.totalInr, 12000);
  });

  it('refuses stays outside the rules', () => {
    const err = (req: Parameters<typeof quoteBooking>[1], t = today) => {
      const r = quoteBooking(stay, req, { isRunner: false, today: t });
      return 'error' in r ? r.error : null;
    };
    assert.match(err({ startDate: '2027-11-20', endDate: '2027-11-20', units: 1 })!, /after check-in/);
    assert.match(err({ startDate: '2027-11-18', endDate: '2027-11-22', units: 1 })!, /at most 3 nights/);
    assert.match(err({ startDate: '2027-11-22', endDate: '2027-11-25', units: 1 })!, /available from/);
    assert.match(err({ startDate: '2027-11-20', endDate: '2027-11-21', units: 1, guests: 3 })!, /sleep at most 2/);
    assert.match(err({ startDate: '2027-11-20', endDate: '2027-11-21', units: 11 })!, /between 1 and 10/);
    assert.match(err({ startDate: '2027-11-20', endDate: '2027-11-21', units: 1 }, d('2027-11-20'))!, /from tomorrow/);
    // The last night may be the last available date: check-out is the day after.
    assert.equal(err({ startDate: '2027-11-22', endDate: '2027-11-24', units: 1 }), null);
  });

  it('prices packages per person for their fixed nights, and tours per seat for one date', () => {
    const pkg = { ...stay, kind: 'PACKAGE', priceInr: 9000, durationNights: 2, runnerDiscountPct: 0 };
    const r = quoteBooking(pkg, { startDate: '2027-11-20', units: 3, guests: 99 }, { isRunner: true, today });
    assert.ok('quote' in r);
    assert.equal(r.quote.totalInr, 27000);
    assert.equal(r.quote.guests, 3);
    assert.equal(dayKey(r.quote.endDate), '2027-11-22');

    const tour = { ...stay, kind: 'TOUR', priceInr: 500 };
    const t = quoteBooking(tour, { startDate: '2027-11-23', units: 4 }, { isRunner: false, today });
    assert.ok('quote' in t);
    assert.equal(t.quote.totalInr, 2000);
    assert.equal(t.quote.days.length, 1);
  });
});

describe('tourism rules: capacity', () => {
  const now = new Date('2027-11-10T10:00:00Z');
  const later = new Date('2027-11-11T10:00:00Z');
  const earlier = new Date('2027-11-09T10:00:00Z');
  const b = (status: string, start: string, end: string, units: number, extra: Record<string, Date> = {}) => ({ status, startDate: d(start), endDate: d(end), units, ...extra });

  it('requests hold places until the partner deadline; accepted ones until the payment deadline', () => {
    assert.equal(holdsCapacity(b(BOOKING_STATUS.REQUESTED, '2027-11-20', '2027-11-21', 1, { respondBy: later }), now), true);
    assert.equal(holdsCapacity(b(BOOKING_STATUS.REQUESTED, '2027-11-20', '2027-11-21', 1, { respondBy: earlier }), now), false);
    assert.equal(holdsCapacity(b(BOOKING_STATUS.REQUESTED, '2027-11-20', '2027-11-21', 1, { respondBy: later }), now, true), false);
    assert.equal(holdsCapacity(b(BOOKING_STATUS.AWAITING_PAYMENT, '2027-11-20', '2027-11-21', 1, { payBy: later }), now, true), true);
    assert.equal(holdsCapacity(b(BOOKING_STATUS.AWAITING_PAYMENT, '2027-11-20', '2027-11-21', 1, { payBy: earlier }), now), false);
    assert.equal(holdsCapacity(b(BOOKING_STATUS.CONFIRMED, '2027-11-20', '2027-11-21', 1), now, true), true);
    for (const s of [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.DECLINED, BOOKING_STATUS.EXPIRED, BOOKING_STATUS.NO_SHOW]) {
      assert.equal(holdsCapacity(b(s, '2027-11-20', '2027-11-21', 1), now), false);
    }
  });

  it('counts each night separately (check-out day is free again)', () => {
    const days = [d('2027-11-20'), d('2027-11-21'), d('2027-11-22')];
    const holding = [b('CONFIRMED', '2027-11-20', '2027-11-22', 2), b('CONFIRMED', '2027-11-21', '2027-11-22', 1)];
    assert.deepEqual([...remainingByDay(days, 3, holding).values()], [1, 0, 3]);
    assert.equal(firstFullDay(days, 3, holding, 1), '2027-11-21');
    assert.equal(firstFullDay([d('2027-11-22')], 3, holding, 3), null);
    assert.equal(dayKey(addDays(d('2027-11-30'), 1)), '2027-12-01');
  });
});

describe('tourism rules: package details', () => {
  it('accepts a sensible package and explains what is wrong otherwise', () => {
    assert.equal(packageProblem(validPackage), null);
    assert.match(packageProblem({ ...validPackage, kind: 'CRUISE' })!, /kind of offer/);
    assert.match(packageProblem({ ...validPackage, availableTo: '2027-11-01' })!, /on or after/);
    assert.match(packageProblem({ ...validPackage, availableTo: '2029-01-01' })!, /at most 366 days/);
    assert.match(packageProblem({ ...validPackage, minNights: 4, maxNights: 2 })!, /Minimum nights/);
    assert.match(packageProblem({ ...validPackage, kind: 'PACKAGE', durationNights: 10 })!, /shorter than the package/);
  });

  it('validates Google Maps links strictly', () => {
    assert.equal(googleMapsUrlProblem('https://maps.app.goo.gl/abc123XYZ', { required: true }), null);
    assert.equal(googleMapsUrlProblem('https://goo.gl/maps/abc123XYZ', { required: true }), null);
    assert.equal(googleMapsUrlProblem('https://www.google.com/maps/place/Vishwa+Shanti+Stupa/@25.0062,85.4394,17z', { required: true }), null);
    assert.equal(googleMapsUrlProblem('https://www.google.co.in/maps?q=25.0062,85.4394', { required: true }), null);
    assert.equal(googleMapsUrlProblem('https://maps.google.com/?q=Rajgir', { required: true }), null);
    assert.equal(googleMapsUrlProblem('', { required: false }), null);
    assert.match(googleMapsUrlProblem('', { required: true })!, /Enter a Google Maps link/);
    assert.match(googleMapsUrlProblem('http://maps.app.goo.gl/abc', { required: true })!, /https:\/\//);
    assert.match(googleMapsUrlProblem('https://evil.com/maps/place/foo', { required: true })!, /valid Google Maps link/);
    assert.match(googleMapsUrlProblem('https://www.google.com/search?q=rajgir', { required: true })!, /valid Google Maps link/);
    assert.match(googleMapsUrlProblem('javascript:alert(1)', { required: true })!, /https:\/\//);
    assert.match(packageProblem({ ...validPackage, mapsUrl: 'https://example.com' })!, /valid Google Maps link/);
    assert.equal(packageProblem({ ...validPackage, mapsUrl: 'https://maps.app.goo.gl/abc123' }), null);
  });

  it('triggers re-review only on price or Google Maps link changes', () => {
    assert.deepEqual([...REVIEWED_FIELDS], ['priceInr', 'mapsUrl']);
  });
});
