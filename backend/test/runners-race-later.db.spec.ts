import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AdminService } from '../src/modules/admin/admin.service';
import { RunnersService } from '../src/modules/runners/runners.service';
import { UsersService, RUNNER_AWAITING_RACE } from '../src/modules/users/users.service';
import { FakeNotifications } from './support/notificationsFake';

/**
 * "Choose my race later" end to end against a real PostgreSQL database with all migrations applied:
 * real transactions, row locks, unique constraints and foreign keys.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database, e.g.
 *   TEST_DATABASE_URL=postgresql://postgres@localhost:55432/rajgir_rehearsal npm test
 * NEVER point it at a shared or production database: it creates and deletes rows.
 */
const url = process.env.TEST_DATABASE_URL;

/** The error's response body (code + message) when a Nest HTTP error was thrown. */
async function failure(promise: Promise<unknown>): Promise<{ status: number; code?: string; message: string }> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    const body = err.getResponse() as string | { code?: string; message: string };
    return typeof body === 'string' ? { status: err.getStatus(), message: body } : { status: err.getStatus(), code: body.code, message: String(body.message) };
  }
  assert.fail('expected the call to fail');
}

const details = {
  dateOfBirth: '1995-08-15',
  gender: 'Female',
  bloodGroup: 'B+',
  tshirtSize: 'M',
  bibName: 'asha',
  emergencyName: 'Ravi Verma',
  emergencyRelation: 'Spouse',
  emergencyPhone: '9876543211',
  city: 'Patna',
  state: 'Bihar',
  pincode: '800001',
  waiverAgreed: true,
};

describe('choose my race later (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let users: UsersService;
  let runners: RunnersService;
  // Letters only: category names feed the digits of registration numbers.
  const tag = Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  const userIds: string[] = [];
  const categoryIds: string[] = [];

  async function newUser(name: string) {
    const user = await prisma.user.create({
      data: { firstName: name, lastName: 'Tester', email: `${name.toLowerCase()}-${tag}@example.com`, phone: String(Math.floor(6e9 + Math.random() * 3e9)), status: 'PENDING_ONBOARDING' },
    });
    userIds.push(user.id);
    return user;
  }

  async function newCategory(distance: string, extra: Record<string, unknown> = {}) {
    const cat = await prisma.eventCategoryConfig.create({
      data: { distance: `${distance} ${tag}${String.fromCharCode(97 + categoryIds.length)}`, title: `Race ${distance}`, fee: 1000, minAge: 18, capacity: 100, isTimed: true, isActive: true, ...extra },
    });
    categoryIds.push(cat.id);
    return cat;
  }

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    users = new UsersService(prisma as any, {} as any);
    runners = new RunnersService(prisma as any, users, new FakeNotifications().asService());
  });

  after(async () => {
    if (!prisma) return;
    await prisma.runnerRegistration.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // drafts cascade
    await prisma.eventCategoryConfig.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.$disconnect();
  });

  it('saves the details without a race: runner account, no entry, nothing to pay', async () => {
    const user = await newUser('Later');
    const res = await runners.registerRunner(user.id, { ...details, raceLater: true });
    assert.equal(res.raceLater, true);
    assert.equal(res.registrationNumber, null);
    assert.equal(res.paymentStatus, null);

    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { runnerDraft: true, runnerRegistrations: true } });
    assert.equal(saved.role, 'RUNNER');
    assert.equal(saved.status, 'ACTIVE');
    assert.equal(saved.runnerRegistrations.length, 0);
    assert.equal(saved.runnerDraft?.bibName, 'ASHA');

    const mine = await users.getRegistration(user.id);
    assert.equal(mine?.role, 'RUNNER');
    assert.equal(mine?.status, RUNNER_AWAITING_RACE);
    assert.equal(mine?.profile.raceChosen, false);

    const notChosen = await failure(runners.getMine(user.id));
    assert.equal(notChosen.status, 404);
    assert.equal(notChosen.code, 'RACE_NOT_CHOSEN');
  });

  it('refuses both a race and raceLater, and refuses a second registration', async () => {
    const user = await newUser('Twice');
    const cat = await newCategory('10 KM');
    assert.match((await failure(runners.registerRunner(user.id, { ...details, raceLater: true, categoryDistance: cat.distance }))).message, /not both/);
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    assert.match((await failure(runners.registerRunner(user.id, { ...details, raceLater: true }))).message, /already saved/);
    assert.match((await failure(runners.registerRunner(user.id, { ...details, categoryDistance: cat.distance }))).message, /Choose your race from your runner portal/);
    assert.equal(await prisma.runnerRegistration.count({ where: { userId: user.id } }), 0);
  });

  it('lets a waiting runner update their saved profile and medical details', async () => {
    const user = await newUser('Editor');
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    const profile = await runners.updateProfile(user.id, { firstName: 'Edited', lastName: 'Name', phone: user.phone!, bibName: 'new bib', tshirtSize: 'L', city: 'Gaya', state: 'Bihar', pincode: '823001' });
    assert.equal((profile as any).raceChosen, false);
    assert.equal(profile.bibName, 'NEW BIB');
    assert.equal(profile.firstName, 'Edited');
    await runners.updateMedical(user.id, { emergencyName: 'Sita', emergencyRelation: 'Sibling', emergencyPhone: '9876500000', bloodGroup: 'O+' });
    const draft = await prisma.runnerDraft.findUniqueOrThrow({ where: { userId: user.id } });
    assert.deepEqual([draft.city, draft.emergencyName, draft.bloodGroup], ['Gaya', 'Sita', 'O+']);
  });

  it('keeps the saved details when the race cannot be entered (closed, not open yet, too young, full, paused)', async () => {
    const user = await newUser('Blocked');
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    const closed = await newCategory('5 KM', { registrationClosesAt: new Date(Date.now() - 60_000) });
    const notYet = await newCategory('3 KM', { registrationOpensAt: new Date(Date.now() + 86_400_000) });
    const adultsOnly = await newCategory('42.2 KM', { minAge: 60 });
    const full = await newCategory('21.1 KM', { capacity: 0 });
    const paused = await newCategory('15 KM', { isActive: false });

    assert.equal((await failure(runners.chooseRace(user.id, { categoryDistance: closed.distance }))).code, 'REGISTRATION_CLOSED');
    assert.match((await failure(runners.chooseRace(user.id, { categoryDistance: notYet.distance }))).message, /opens on/);
    assert.match((await failure(runners.chooseRace(user.id, { categoryDistance: adultsOnly.distance }))).message, /at least 60 years old/);
    assert.equal((await failure(runners.chooseRace(user.id, { categoryDistance: full.distance }))).code, 'CATEGORY_FULL');
    assert.match((await failure(runners.chooseRace(user.id, { categoryDistance: paused.distance }))).message, /closed/);
    assert.match((await failure(runners.chooseRace(user.id, { categoryDistance: `missing ${tag}` }))).message, /does not exist/);

    assert.ok(await prisma.runnerDraft.findUnique({ where: { userId: user.id } }), 'the saved details are kept');
    assert.equal(await prisma.runnerRegistration.count({ where: { userId: user.id } }), 0);
  });

  it('turns the saved details into a priced, pending race entry and removes the draft', async () => {
    const user = await newUser('Chooser');
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    const cat = await newCategory('21.1 KM', { fee: 1400 });

    const res = await runners.chooseRace(user.id, { categoryDistance: cat.distance, selectedAddons: ['hoodie', 'hoodie', 'unknown'], couponCode: 'earlybird', estimatedFinishTime: '1:55' });
    assert.equal(res.raceLater, false);
    assert.match(res.registrationNumber!, /^RJG-2027-211K-\d{4}$/);
    assert.equal(res.paymentStatus, 'PENDING');

    const reg = await prisma.runnerRegistration.findFirstOrThrow({ where: { userId: user.id } });
    assert.equal(reg.raceCategoryId, cat.id);
    // Add-ons and coupons are switched off (pricing.ts): they are ignored and the runner pays the race fee.
    assert.deepEqual([reg.baseFee, reg.grossAmount, reg.discountAmount, reg.netAmount, reg.couponCode], [1400, 1400, 0, 1400, null]);
    assert.deepEqual([reg.bibName, reg.city, reg.emergencyPhone, reg.estimatedFinishTime], ['ASHA', 'Patna', '9876543211', '1:55']);
    assert.equal(reg.dateOfBirth.toISOString().slice(0, 10), '1995-08-15');
    assert.equal(await prisma.runnerDraft.count({ where: { userId: user.id } }), 0);

    const mine = await users.getRegistration(user.id);
    assert.equal(mine?.status, 'PENDING', 'from now on it is an ordinary registration waiting for payment');

    const again = await failure(runners.chooseRace(user.id, { categoryDistance: cat.distance }));
    assert.equal(again.code, 'RACE_ALREADY_CHOSEN');
  });

  it('a double submit creates exactly one entry', async () => {
    const user = await newUser('Double');
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    const cat = await newCategory('10 KM');
    const results = await Promise.allSettled([1, 2, 3].map(() => runners.chooseRace(user.id, { categoryDistance: cat.distance })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    for (const r of results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')) {
      assert.equal((r.reason.getResponse() as { code: string }).code, 'RACE_ALREADY_CHOSEN');
    }
    assert.equal(await prisma.runnerRegistration.count({ where: { userId: user.id } }), 1);
  });

  it('two waiting runners cannot both take the last place', async () => {
    const [a, b] = [await newUser('LastA'), await newUser('LastB')];
    await runners.registerRunner(a.id, { ...details, raceLater: true });
    await runners.registerRunner(b.id, { ...details, raceLater: true });
    const cat = await newCategory('5 KM', { capacity: 1 });
    const results = await Promise.allSettled([a, b].map((u) => runners.chooseRace(u.id, { categoryDistance: cat.distance })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await prisma.runnerRegistration.count({ where: { raceCategoryId: cat.id } }), 1);
    const loser = [a, b][results.findIndex((r) => r.status === 'rejected')];
    assert.ok(await prisma.runnerDraft.findUnique({ where: { userId: loser.id } }), 'the runner who missed out keeps their saved details');
  });

  it('the public list reports the window; staff see waiting runners; deleting the account removes the draft', async () => {
    const closed = await newCategory('7 KM', { registrationClosesAt: new Date(Date.now() - 1000) });
    const listed = (await new AdminService(prisma as any).listPublicEventCategories()).find((c) => c.id === closed.id);
    assert.equal(listed?.registrationState, 'CLOSED');

    const waiting = await prisma.runnerDraft.count();
    const overview = await new AdminService(prisma as any).getPlatformOverview();
    assert.equal(overview.runnersAwaitingRace, waiting);

    const user = await newUser('Leaver');
    await runners.registerRunner(user.id, { ...details, raceLater: true });
    await prisma.user.delete({ where: { id: user.id } });
    assert.equal(await prisma.runnerDraft.count({ where: { userId: user.id } }), 0);
  });
});
