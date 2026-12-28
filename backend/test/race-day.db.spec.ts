import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { raceDate } from '../src/common/constants/event';
import { AdminService } from '../src/modules/admin/admin.service';
import type { UpsertEventCategoryDto } from '../src/modules/admin/dto/admin.dto';
import { raceStartInstant } from '../src/modules/race-day/race-day.rules';
import { RaceDayService } from '../src/modules/race-day/race-day.service';

/**
 * Race locations and race-day arrivals against a real PostgreSQL database with all migrations applied: staff set a
 * race's location by pasting a Google Maps link on the race category, the public list carries the Maps link, runners
 * check in by GPS against the location of the race THEY are registered for (too far, imprecise, once only), and
 * staff list (all races or one), mark, annotate and undo arrivals.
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
    const body = err.getResponse() as string | { message: string | string[] };
    return { status: err.getStatus(), message: typeof body === 'string' ? body : String(body.message) };
  }
  assert.fail('expected the call to fail');
}

describe('race locations and arrivals (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let raceDay: RaceDayService;
  let admin: AdminService;
  const tag = Math.random().toString(36).slice(2, 8);
  const staff = { id: '00000000-0000-4000-8000-0000000000ab', email: `race-day-staff-${tag}@example.com`, role: 'SUPER_ADMIN' };
  const userIds: string[] = [];
  /** Two races starting at different places: 10K at the stadium, 5K at the Stupa ~1.7 km away. */
  let tenK: string;
  let fiveK: string;
  const stadium = { latitude: 25.0321, longitude: 85.4199 };
  const stupa = { latitude: 25.0161, longitude: 85.4226 };
  // Race morning, inside both check-in windows (both races start at 06:00 IST).
  const raceMorning = () => new Date(raceStartInstant(raceDate(), '06:00').getTime() - 30 * 60_000);

  async function base(id: string): Promise<UpsertEventCategoryDto> {
    const c = await prisma.eventCategoryConfig.findUniqueOrThrow({ where: { id } });
    return { id: c.id, distance: c.distance, title: c.title, fee: c.fee, minAge: c.minAge, startTime: c.startTime, cutoffMinutes: c.cutoffMinutes, capacity: c.capacity, isTimed: c.isTimed, isActive: c.isActive };
  }

  async function runner(name: string, categoryId: string, paymentStatus = 'CONFIRMED') {
    const user = await prisma.user.create({
      data: { firstName: name, lastName: 'Runner', email: `${name.toLowerCase()}-${tag}@example.com`, phone: String(Math.floor(6e9 + Math.random() * 3e9)), role: 'RUNNER', status: 'ACTIVE' },
    });
    userIds.push(user.id);
    const reg = await prisma.runnerRegistration.create({
      data: {
        userId: user.id,
        registrationNumber: `RD-${tag}-${name}`.slice(0, 32),
        raceCategoryId: categoryId,
        baseFee: 500,
        dateOfBirth: new Date('1990-01-01'),
        ageOnRaceDay: 37,
        gender: 'Female',
        bibName: name.slice(0, 20),
        bloodGroup: 'O+',
        tshirtSize: 'M',
        emergencyName: 'Contact',
        emergencyRelation: 'Friend',
        emergencyPhone: '9000000000',
        city: 'Rajgir',
        state: 'Bihar',
        pincode: '803116',
        grossAmount: 500,
        netAmount: 500,
        paymentStatus,
      },
    });
    return { userId: user.id, registrationId: reg.id };
  }

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    await prisma.$connect();
    raceDay = new RaceDayService(prisma as never);
    // Short links are never really fetched in tests.
    raceDay.mapsFetch = async (link) =>
      link === 'https://maps.app.goo.gl/rajgirTest'
        ? { status: 302, location: 'https://www.google.com/maps/place/Rajgir/@25.03,85.41,17z/data=!3d25.0321!4d85.4199' }
        : { status: 404, location: null };
    admin = new AdminService(prisma as never);
    tenK = (await prisma.eventCategoryConfig.create({ data: { distance: `T10-${tag}`, title: `10K ${tag}`, fee: 900, startTime: '06:00', cutoffMinutes: 120, capacity: 100 } })).id;
    fiveK = (await prisma.eventCategoryConfig.create({ data: { distance: `T5-${tag}`, title: `5K ${tag}`, fee: 500, startTime: '06:00', cutoffMinutes: 90, capacity: 100 } })).id;
  });

  after(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // registrations and arrivals cascade
    await prisma.eventCategoryConfig.deleteMany({ where: { id: { in: [tenK, fiveK] } } });
    await prisma.auditLog.deleteMany({ where: { actorEmail: staff.email } });
    await prisma.$disconnect();
  });

  it('reads coordinates from pasted text, full links and short links (the Fetch button)', async () => {
    assert.deepEqual(await raceDay.resolveMapsLink('25.0321, 85.4199'), { latitude: 25.0321, longitude: 85.4199, resolvedFrom: 'text' });
    assert.deepEqual(await raceDay.resolveMapsLink('https://maps.app.goo.gl/rajgirTest'), { latitude: 25.0321, longitude: 85.4199, resolvedFrom: 'link' });
    assert.equal((await failure(raceDay.resolveMapsLink('https://maps.app.goo.gl/missing'))).status, 400);
    assert.equal((await failure(raceDay.resolveMapsLink('https://example.com/map'))).status, 400);
  });

  it('each race gets its own location from a pasted Google Maps link; the public list carries the Maps link', async () => {
    // Coordinates are read from the link when none are sent.
    const link10 = 'https://www.google.com/maps/place/Rajgir+Stadium/@25.03,85.41,17z/data=!3d25.0321!4d85.4199';
    await admin.upsertEventCategory({ ...(await base(tenK)), locationName: ' Rajgir Stadium ', locationDirections: 'Gate 2', mapsLink: link10 }, staff);
    await admin.upsertEventCategory({ ...(await base(fiveK)), locationName: 'Vishwa Shanti Stupa', mapsLink: '25.0161, 85.4226', checkInRadiusM: 200 }, staff);

    const ten = await prisma.eventCategoryConfig.findUniqueOrThrow({ where: { id: tenK } });
    assert.equal(ten.locationName, 'Rajgir Stadium');
    assert.equal(ten.mapsLink, link10);
    assert.deepEqual([ten.latitude, ten.longitude], [stadium.latitude, stadium.longitude]);
    assert.equal(ten.checkInRadiusM, 300);

    const pub = await admin.listPublicEventCategories();
    const p10 = pub.find((c) => c.id === tenK);
    const p5 = pub.find((c) => c.id === fiveK);
    assert.deepEqual(p10?.location, { name: 'Rajgir Stadium', directions: 'Gate 2', latitude: 25.0321, longitude: 85.4199, mapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=25.0321,85.4199' });
    assert.equal(p5?.location?.mapsUrl, 'https://www.google.com/maps/dir/?api=1&destination=25.0161,85.4226');
    assert.ok(!('mapsLink' in (p10 as object)) && !('checkInRadiusM' in (p10 as object)), 'internal fields stay internal');

    // Saving other fields keeps the location; bad input is refused; clearing the link clears it.
    await admin.upsertEventCategory({ ...(await base(tenK)), title: `Renamed ${tag}` }, staff);
    assert.equal((await prisma.eventCategoryConfig.findUniqueOrThrow({ where: { id: tenK } })).latitude, stadium.latitude);
    assert.equal((await failure(admin.upsertEventCategory({ ...(await base(tenK)), latitude: 25.03 }, staff))).status, 400);
    assert.equal((await failure(admin.upsertEventCategory({ ...(await base(tenK)), mapsLink: 'https://example.com/x' }, staff))).status, 400);
    await admin.upsertEventCategory({ ...(await base(fiveK)), mapsLink: null }, staff);
    assert.equal((await admin.listPublicEventCategories()).find((c) => c.id === fiveK)?.location, null);
    await admin.upsertEventCategory({ ...(await base(fiveK)), mapsLink: '', latitude: stupa.latitude, longitude: stupa.longitude }, staff);
    assert.equal((await prisma.eventCategoryConfig.findUniqueOrThrow({ where: { id: fiveK } })).latitude, stupa.latitude);
  });

  it("runners check in against their own race's location: too far, imprecise, arrived, only once", async () => {
    const asha = await runner('Asha', tenK);
    const kiran = await runner('Kiran', fiveK);
    const unpaid = await runner('Unpaid', tenK, 'PENDING');
    const atStadium = { latitude: 25.0322, longitude: 85.42, accuracyM: 12 };

    const mine = await raceDay.myRaceDay(asha.userId, raceMorning());
    assert.equal(mine.races.length, 1);
    assert.equal(mine.races[0].location?.name, 'Rajgir Stadium');
    assert.equal(mine.races[0].location?.checkInRadiusM, 300);
    assert.equal(mine.races[0].window.state, 'OPEN');
    assert.equal((await raceDay.myRaceDay(unpaid.userId)).races.length, 0, 'unpaid entries are not listed');

    const dayBefore = new Date(raceMorning().getTime() - 24 * 3600_000);
    assert.match((await failure(raceDay.checkIn(asha.userId, { registrationId: asha.registrationId, ...atStadium }, dayBefore))).message, /Check-in opens/);
    assert.equal((await failure(raceDay.checkIn(unpaid.userId, { registrationId: unpaid.registrationId, ...atStadium }, raceMorning()))).status, 400);
    assert.equal((await failure(raceDay.checkIn(unpaid.userId, { registrationId: asha.registrationId, ...atStadium }, raceMorning()))).status, 404, "another runner's entry");

    // A 5K runner standing at the 10K start is ~1.8 km from THEIR start: not checked in.
    const wrongStart = await raceDay.checkIn(kiran.userId, { registrationId: kiran.registrationId, ...atStadium }, raceMorning());
    assert.equal(wrongStart.status, 'TOO_FAR');
    assert.ok('distanceM' in wrongStart && wrongStart.distanceM > 1500);
    assert.equal((await raceDay.checkIn(kiran.userId, { registrationId: kiran.registrationId, ...stupa, accuracyM: 3000 }, raceMorning())).status, 'IMPRECISE');
    assert.equal((await raceDay.checkIn(kiran.userId, { registrationId: kiran.registrationId, ...stupa, accuracyM: 10 }, raceMorning())).status, 'ARRIVED');

    assert.equal(await prisma.runnerArrival.count({ where: { registrationId: asha.registrationId } }), 0, 'nothing recorded yet');
    assert.equal((await raceDay.checkIn(asha.userId, { registrationId: asha.registrationId, ...atStadium }, raceMorning())).status, 'ARRIVED');
    assert.equal((await raceDay.checkIn(asha.userId, { registrationId: asha.registrationId, ...atStadium }, raceMorning())).status, 'ALREADY');
    const row = await prisma.runnerArrival.findUniqueOrThrow({ where: { registrationId: asha.registrationId } });
    assert.equal(row.method, 'GPS');
    assert.ok(row.distanceM != null && row.distanceM < 50);

    // Two taps at once still make one arrival.
    const ravi = await runner('Ravi', tenK);
    const both = await Promise.all([1, 2].map(() => raceDay.checkIn(ravi.userId, { registrationId: ravi.registrationId, ...atStadium }, raceMorning())));
    assert.deepEqual(both.map((r) => r.status).sort(), ['ALREADY', 'ARRIVED']);

    // A race with no location cannot be checked in to.
    await admin.upsertEventCategory({ ...(await base(fiveK)), mapsLink: null }, staff);
    const late = await runner('Late', fiveK);
    assert.match((await failure(raceDay.checkIn(late.userId, { registrationId: late.registrationId, ...stupa }, raceMorning()))).message, /not set the location/);
    await admin.upsertEventCategory({ ...(await base(fiveK)), mapsLink: '25.0161, 85.4226' }, staff);
  });

  it('staff see all races or one, and mark, annotate and undo arrivals', async () => {
    const meera = await runner('Meera', tenK);
    const marked = await raceDay.markArrival({ registrationId: meera.registrationId, note: 'No phone' }, staff);
    assert.equal(marked.method, 'STAFF');
    assert.equal(marked.markedBy, staff.email);
    assert.equal((await failure(raceDay.markArrival({ registrationId: meera.registrationId }, staff))).status, 409);

    // All races: both of our races' runners; one race: only its runners.
    const all = await raceDay.listArrivals({ q: tag });
    const one = await raceDay.listArrivals({ categoryId: tenK });
    const s10 = one.summary.find((s) => s.categoryId === tenK);
    const s5 = one.summary.find((s) => s.categoryId === fiveK);
    assert.equal(s10?.paid, 3, 'Asha, Ravi, Meera (the unpaid entry is not counted)');
    assert.equal(s10?.arrived, 3);
    assert.equal(s5?.paid, 2);
    assert.equal(s5?.arrived, 1);
    assert.equal(s10?.location?.name, 'Rajgir Stadium');
    assert.ok(one.runners.every((r) => r.category.id === tenK));
    assert.equal(one.total, 3);
    // Registration numbers carry the tag: all races together list both races' runners.
    assert.equal(all.total, 5);
    assert.deepEqual([...new Set(all.runners.map((r) => r.category.id))].sort(), [tenK, fiveK].sort());
    assert.equal((await raceDay.listArrivals({ categoryId: fiveK, status: 'missing' })).runners[0]?.name, 'Late Runner');
    const found = await raceDay.listArrivals({ q: 'meera' });
    assert.equal(found.runners.find((r) => r.registrationId === meera.registrationId)?.arrival?.note, 'No phone');

    await raceDay.updateArrivalNote(marked.id, 'Bib checked at the start', staff);
    assert.equal((await prisma.runnerArrival.findUniqueOrThrow({ where: { id: marked.id } })).note, 'Bib checked at the start');
    await raceDay.removeArrival(marked.id, staff);
    assert.ok((await raceDay.listArrivals({ categoryId: tenK, status: 'missing' })).runners.some((r) => r.registrationId === meera.registrationId));
    assert.equal((await failure(raceDay.removeArrival(marked.id, staff))).status, 404);
    assert.ok((await prisma.auditLog.count({ where: { actorEmail: staff.email, targetType: 'RACE_DAY' } })) >= 3);
  });
});
