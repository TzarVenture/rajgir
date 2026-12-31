import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AdminService } from '../src/modules/admin/admin.service';
import { InfluencersAdminService } from '../src/modules/influencers/influencers-admin.service';
import { InfluencersService } from '../src/modules/influencers/influencers.service';
import { FeedService } from '../src/modules/feed/feed.service';
import { PayoutsService } from '../src/modules/influencers/payouts.service';
import { ReferralsService } from '../src/modules/influencers/referrals.service';
import type { YouTubeFetcher, YouTubeResult } from '../src/modules/influencers/youtube.fetcher';
import { UsersService } from '../src/modules/users/users.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { FakeNotifications } from './support/notificationsFake';

/** Influencer flow against a real PostgreSQL database. Runs only when TEST_DATABASE_URL points at a disposable one. */
const url = process.env.TEST_DATABASE_URL;

async function status(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    return err.getStatus();
  }
  assert.fail('expected the call to fail');
}

describe('influencer flow (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let users: UsersService;
  let service: InfluencersService;
  let admin: InfluencersAdminService;
  let referrals: ReferralsService;
  let payouts: PayoutsService;
  let notes: FakeNotifications;
  const tag = Math.random().toString(36).slice(2, 8);
  const actor = { id: randomUUID(), email: `staff-${tag}@example.com`, role: 'SUPER_ADMIN' as const };
  let youtube: YouTubeResult = { status: 'unavailable', reason: 'off' };
  let n = 0;

  const account = (referralCode?: string) => {
    n += 1;
    return { firstName: 'Asha', lastName: `T${n}`, email: `inf-${tag}-${n}@example.com`, mobile: String(Math.floor(6e9 + Math.random() * 3e9)), password: 'password123', referralCode };
  };
  const registration = (extra = {}) => ({
    targetNiche: 'Running',
    collaborationDeliverables: '2 reels',
    socialAccounts: [{ platform: 'INSTAGRAM' as const, profile: `@asha_${tag}`, followers: 1000 }],
    ...extra,
  });
  const apply = async (extra = {}) => {
    const acc = account();
    await service.registerInfluencerWithAccount({ account: acc, registration: registration(extra) });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: acc.email }, include: { influencer: true } });
    return { userId: user.id, id: user.influencer!.id };
  };
  const signUp = async (code?: string) => {
    const { user } = await users.createAccountAndRoleProfile({ ...account(code), role: 'RUNNER' }, async () => null);
    return user.id;
  };
  const approvedWithLink = async (code: string) => {
    const inf = await apply();
    await admin.review(inf.id, { decision: 'approve' }, actor);
    await admin.setReferralAccess(inf.id, { enabled: true }, actor);
    const link = await referrals.createMine(inf.userId, { label: 'Insta', code });
    return { ...inf, link };
  };

  before(() => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    const db = prisma as unknown as PrismaService;
    const auth = { signUp: async () => ({ data: { user: { id: randomUUID(), identities: [{}] }, session: null }, error: null }) };
    const authAdmin = { createUser: async () => ({ data: { user: { id: randomUUID() } }, error: null }), deleteUser: async () => ({}) };
    const supabase = { anon: { auth }, admin: { auth: { admin: authAdmin } } } as any;
    notes = new FakeNotifications();
    const noteService = notes.asService();
    users = new UsersService(db, supabase, noteService);
    const fetcher = { get enabled() { return youtube.status !== 'unavailable'; }, fetch: async () => youtube } as unknown as YouTubeFetcher;
    service = new InfluencersService(db, users, fetcher, noteService);
    referrals = new ReferralsService(db, noteService);
    payouts = new PayoutsService(db, noteService);
    admin = new InfluencersAdminService(db, new AdminService(db, supabase, undefined, noteService), service, referrals, payouts, noteService);
  });

  after(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `inf-${tag}-` } } });
    await prisma.influencerPayment.deleteMany({ where: { recordedBy: actor.email } });
    await prisma.auditLog.deleteMany({ where: { actorEmail: actor.email } });
    await prisma.$disconnect();
  });

  it('applies as pending with several accounts and one main account; staff notes never reach the influencer', async () => {
    const inf = await apply({ socialAccounts: [{ platform: 'INSTAGRAM', profile: 'one', followers: 5 }, { platform: 'WEBSITE', profile: 'https://one.in', isPrimary: true }] });
    await admin.update(inf.id, { adminNotes: 'secret note' }, actor);
    const me = await service.me(inf.userId);
    assert.equal(me.status, 'pending');
    assert.deepEqual(me.socialAccounts.map((a) => [a.platform, a.isPrimary]), [['WEBSITE', true], ['INSTAGRAM', false]]);
    assert.ok(!JSON.stringify(me).includes('secret note'));
    assert.ok(!JSON.stringify(await users.getRegistration(inf.userId)).includes('secret note'));
    assert.equal((await admin.detail(inf.id)).adminNotes, 'secret note');
  });

  it('creates no account when a link is wrong, repeated or has no follower count', async () => {
    const count = await prisma.user.count();
    for (const socialAccounts of [
      [{ platform: 'INSTAGRAM', profile: 'https://evil.com/x', followers: 1 }],
      [{ platform: 'INSTAGRAM', profile: 'abc', followers: 1 }, { platform: 'INSTAGRAM', profile: '@ABC', followers: 1 }],
      [{ platform: 'FACEBOOK', profile: 'abc' }],
    ]) assert.equal(await status(apply({ socialAccounts })), 400);
    assert.equal(await prisma.user.count(), count);
  });

  it('review: reasons, allowed steps, login untouched, apply again', async () => {
    const inf = await apply();
    assert.equal(await status(admin.review(inf.id, { decision: 'reject' }, actor)), 400);
    assert.equal(await status(admin.review(inf.id, { decision: 'suspend', reason: 'x' }, actor)), 409);
    await admin.review(inf.id, { decision: 'reject', reason: 'Wrong link' }, actor);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: inf.userId } })).status, 'ACTIVE');
    assert.equal((await service.me(inf.userId)).statusReason, 'Wrong link');
    await service.updateMe(inf.userId, { bio: 'Fixed' });
    assert.equal((await service.resubmit(inf.userId)).status, 'pending');
    assert.equal(await status(service.resubmit(inf.userId)), 409);
    await admin.review(inf.id, { decision: 'approve' }, actor);
    await admin.review(inf.id, { decision: 'suspend', reason: 'Spam' }, actor);
    assert.equal(await status(service.updateMe(inf.userId, { bio: 'no' })), 403);
    await admin.review(inf.id, { decision: 'approve' }, actor);
    await admin.remove(inf.id, actor);
    assert.equal(await status(service.updateMe(inf.userId, { bio: 'no' })), 403);
    await admin.review(inf.id, { decision: 'restore' }, actor);
    assert.equal((await service.me(inf.userId)).status, 'pending');
  });

  it('approving lifts only a suspension that an old rejection caused', async () => {
    const [old, other] = [await apply(), await apply()];
    await prisma.influencer.update({ where: { id: old.id }, data: { status: 'rejected' } });
    await prisma.user.updateMany({ where: { id: { in: [old.userId, other.userId] } }, data: { status: 'SUSPENDED' } });
    for (const i of [old, other]) await admin.review(i.id, { decision: 'approve' }, actor);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: old.userId } })).status, 'ACTIVE');
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: other.userId } })).status, 'SUSPENDED');
  });

  it('a checked account goes back to unchecked when the influencer changes it; others cannot touch it', async () => {
    const [inf, stranger] = [await apply(), await apply()];
    const id = (await service.me(inf.userId)).socialAccounts[0].id;
    const fixed = await admin.updateAccount(inf.id, id, { followers: 900 }, actor);
    assert.ok(fixed.checkedAt && fixed.source === 'admin');
    assert.ok((await service.updateMyAccount(inf.userId, id, { followers: 900 })).checkedAt, 'no change keeps the check');
    const changed = await service.updateMyAccount(inf.userId, id, { followers: 5000 });
    assert.deepEqual([changed.checkedAt, changed.source, changed.followers], [null, 'influencer', 5000]);
    assert.equal(await status(service.updateMyAccount(stranger.userId, id, { followers: 1 })), 404);
    assert.equal(await status(service.removeMyAccount(inf.userId, id)), 400);
    const second = await service.addMyAccount(inf.userId, { platform: 'X', profile: 'asha', followers: 3 });
    assert.equal(await status(service.addMyAccount(inf.userId, { platform: 'X', profile: '@Asha', followers: 3 })), 409);
    await service.removeMyAccount(inf.userId, id);
    assert.deepEqual((await service.me(inf.userId)).socialAccounts.map((a) => [a.id, a.isPrimary]), [[second.id, true]]);
  });

  it('fills in YouTube numbers, keeps a number set by staff, and refreshes copied rows', async () => {
    const channel = (followers: number) => ({ status: 'ok' as const, channel: { displayName: 'Ch', avatarUrl: null, followers, totalViews: 10, videoCount: 2 } });
    try {
      youtube = channel(500);
      const inf = await apply({ socialAccounts: [{ platform: 'YOUTUBE', profile: '@chan' }] });
      const [yt] = (await service.me(inf.userId)).socialAccounts;
      assert.deepEqual([yt.source, yt.followers, yt.displayName], ['auto', 500, 'Ch']);
      assert.equal((await service.updateMyAccount(inf.userId, yt.id, { followers: 999999 })).followers, 500);
      // As written by the migration: microseconds, never fetched.
      await prisma.$executeRaw`UPDATE influencer_social_accounts SET updated_at = now(), fetched_at = NULL, source = 'influencer' WHERE id = ${yt.id}::uuid`;
      youtube = channel(600);
      assert.ok((await service.refreshStale()) >= 1);
      assert.equal((await service.me(inf.userId)).socialAccounts[0].followers, 600);
      assert.equal(await service.refreshStale(), 0, 'fresh numbers are left alone');
      await admin.updateAccount(inf.id, yt.id, { followers: 7 }, actor);
      await admin.refreshAccount(inf.id, yt.id);
      assert.equal((await service.me(inf.userId)).socialAccounts[0].followers, 7);
      youtube = { status: 'not_found' };
      assert.equal(await status(apply({ socialAccounts: [{ platform: 'YOUTUBE', profile: '@nobody' }] })), 400);
    } finally {
      youtube = { status: 'unavailable', reason: 'off' };
    }
  });

  it('referral access: approval, request, enable, limit and unique codes', async () => {
    const inf = await apply();
    assert.equal(await status(referrals.request(inf.userId)), 409);
    assert.equal(await status(admin.setReferralAccess(inf.id, { enabled: true }, actor)), 400);
    await admin.review(inf.id, { decision: 'approve' }, actor);
    assert.equal(await status(referrals.createMine(inf.userId, { label: 'x' })), 403);
    assert.equal((await referrals.request(inf.userId, 'please')).access, 'requested');
    assert.equal(await status(referrals.request(inf.userId)), 409);
    await admin.setReferralAccess(inf.id, { enabled: true, maxLinks: 2 }, actor);
    const code = `T${tag}A`.toUpperCase();
    const a = await referrals.createMine(inf.userId, { label: 'Insta', code });
    assert.equal(await status(referrals.createMine(inf.userId, { label: 'Again', code: code.toLowerCase() })), 409);
    assert.equal(await status(referrals.createMine(inf.userId, { label: 'Bad', code: 'a b' })), 400);
    // Three requests at once for the one free place.
    const results = await Promise.allSettled([1, 2, 3].map(() => referrals.createMine(inf.userId, { label: 'Auto' })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    await referrals.updateMine(inf.userId, a.id, { isActive: false });
    await referrals.createMine(inf.userId, { label: 'Third' });
    assert.equal(await status(referrals.updateMine(inf.userId, a.id, { isActive: true })), 400);
    const other = await approvedWithLink(`T${tag}B`);
    assert.equal(await status(referrals.updateMine(other.userId, a.id, { label: 'mine now' })), 404);
  });

  it('a link made by staff counts clicks at once, but never undoes a switch-off', async () => {
    const inf = await apply();
    const make = (label: string) => admin.createLink(inf.id, { label }, actor);
    const access = async () => (await referrals.overviewFor(inf.userId)).access;
    assert.equal(await status(make('Too early')), 400);
    await admin.review(inf.id, { decision: 'approve' }, actor);
    await referrals.request(inf.userId);
    const link = await make('Insta');
    assert.equal(await access(), 'enabled');
    assert.equal((await referrals.click({ code: link.code, visitorId: randomUUID(), userAgent: 'Mozilla/5.0 Chrome/143.0' })).counted, true);
    assert.equal((await referrals.overview(inf.id)).totals.clicks, 1);
    await admin.setReferralAccess(inf.id, { enabled: false }, actor);
    assert.equal(await status(make('Again')), 400);
    assert.equal(await access(), 'disabled');
  });

  it('counts clicks, visitors, signups and paid registrations, and stops when the link stops working', async () => {
    const code = `T${tag}C`;
    const inf = await approvedWithLink(code);
    const [v1, v2] = [randomUUID(), randomUUID()];
    const ua = 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile';
    for (const visitorId of [v1, v1, v2]) assert.equal((await referrals.click({ code: code.toLowerCase(), visitorId, userAgent: ua })).counted, true);
    assert.equal((await referrals.click({ code, visitorId: v2, userAgent: 'WhatsApp/2.0' })).counted, false);
    assert.equal(await status(referrals.click({ code, visitorId: 'nope', userAgent: ua })), 400);

    const buyer = await signUp(code.toLowerCase());
    await signUp(code);
    await signUp('NO-SUCH-CODE');
    await signUp();
    const race = (await prisma.eventCategoryConfig.findFirst()) ?? (await prisma.eventCategoryConfig.create({ data: { distance: `T${tag}`, title: 'T', fee: 1, minAge: 1, startTime: '05:00', cutoffMinutes: 1, capacity: 1, isTimed: false } }));
    const reg = (userId: string, paymentStatus: string) => ({
      userId, registrationNumber: `${tag}${paymentStatus}`.slice(0, 32), raceCategoryId: race.id, baseFee: 1, dateOfBirth: new Date('1990-01-01'), ageOnRaceDay: 36, gender: 'F', bibName: 'T', bloodGroup: 'O+', tshirtSize: 'M',
      emergencyName: 'a', emergencyRelation: 'b', emergencyPhone: '9', city: 'c', state: 's', pincode: '8', grossAmount: 1, netAmount: 1, paymentStatus,
    });
    await prisma.runnerRegistration.create({ data: reg(buyer, 'PENDING') });
    const expected = { clicks: 3, visitors: 2, signups: 2, paid: 0 };
    assert.deepEqual((await referrals.overviewFor(inf.userId)).totals, expected);
    await prisma.runnerRegistration.updateMany({ where: { userId: buyer }, data: { paymentStatus: 'CONFIRMED' } });
    const o = await referrals.overviewFor(inf.userId);
    assert.deepEqual(o.totals, { ...expected, paid: 1 });
    assert.equal(o.daily.length, 30);
    assert.deepEqual([o.daily[29].clicks, o.daily[29].signups], [3, 2]);
    assert.ok(!JSON.stringify(o).includes('@example.com'), 'influencers never see who signed up');
    const people = await admin.signups(inf.id);
    assert.deepEqual(people.map((p) => p.paid).sort(), [0, 1]);
    const listed = (await admin.list(500)).influencers.find((i) => i.id === inf.id)!;
    assert.deepEqual([listed.clicks, listed.signups], [3, 2]);

    const blocked = async () => {
      assert.equal(await status(referrals.click({ code, visitorId: v1, userAgent: ua })), 404);
      await signUp(code);
      assert.equal((await referrals.overview(inf.id)).totals.signups, 2);
    };
    await referrals.updateMine(inf.userId, inf.link.id, { isActive: false });
    await blocked();
    await admin.updateLink(inf.link.id, { isActive: true }, actor);
    await admin.review(inf.id, { decision: 'suspend', reason: 'x' }, actor);
    await blocked();
    await admin.review(inf.id, { decision: 'approve' }, actor);
    await admin.setReferralAccess(inf.id, { enabled: false }, actor);
    await blocked();
  });

  it('payment details: masked for the influencer, full for staff, never in the audit log', async () => {
    const inf = await apply();
    assert.deepEqual(await payouts.myDetails(inf.userId), { details: null });
    assert.equal(await status(payouts.saveMyDetails(inf.userId, { accountHolder: 'Asha', pan: 'ABCDE1234F' })), 400);
    const bank = { accountHolder: 'Asha', accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: 'SBI', pan: 'ABCDE1234F' };
    const mine = JSON.stringify([await payouts.saveMyDetails(inf.userId, bank), await payouts.myDetails(inf.userId), await service.me(inf.userId), await users.getRegistration(inf.userId)]);
    assert.ok(mine.includes('9012') && !mine.includes('123456789012') && !mine.includes('ABCDE1234F'));
    await payouts.saveMyDetails(inf.userId, { upiId: 'asha@okbank' });
    const { details } = (await admin.detail(inf.id)).payout;
    assert.deepEqual([details?.accountNumber, details?.pan, details?.upiId], ['123456789012', 'ABCDE1234F', 'asha@okbank']);
    assert.ok(!JSON.stringify((await admin.list(500)).influencers).includes('123456789012'));
    assert.deepEqual(await payouts.deleteMyDetails(inf.userId), { deleted: true });
    assert.deepEqual(await payouts.myDetails(inf.userId), { details: null });
    assert.equal(await status(payouts.deleteMyDetails(inf.userId)), 404);
    await admin.remove(inf.id, actor);
    assert.equal(await status(payouts.saveMyDetails(inf.userId, { upiId: 'x1@okbank' })), 403);
    assert.ok(!JSON.stringify(await prisma.auditLog.findMany({ where: { actorEmail: actor.email } })).includes('123456789012'));
  });

  it('payments: recorded once, cancelled not deleted, and kept after the account is gone', async () => {
    const [inf, other] = [await apply(), await apply()];
    const pay = (extra = {}) => admin.recordPayment(inf.id, { amount: 5000, paidOn: '2026-01-15', method: 'UPI', reference: `UTR${tag}`, ...extra }, actor);
    assert.equal(await status(pay({ paidOn: '2999-01-01' })), 400);
    assert.equal(await status(pay({ reference: '  ' })), 400);
    const twice = await Promise.allSettled([pay(), pay({ reference: `utr${tag}` })]);
    assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1);
    const second = await pay({ reference: `B${tag}`, amount: 700, method: 'BANK' });
    assert.equal((await payouts.myPayments(inf.userId)).total, 5700);
    assert.equal((await payouts.myPayments(other.userId)).payments.length, 0);
    const edit = (dto: object, who = inf.id) => admin.updatePayment(who, second.id, dto, actor);
    assert.equal((await edit({ amount: 900, note: ' Reel ' })).amount, 900);
    assert.equal(await status(edit({ reference: `utr${tag}` })), 409);
    assert.equal(await status(edit({ paidOn: '2999-01-01' })), 400);
    assert.equal(await status(edit({ amount: 1 }, other.id)), 404);
    const log = await prisma.auditLog.findFirst({ where: { actorEmail: actor.email, action: 'UPDATE_INFLUENCER_PAYMENT' } });
    assert.ok(JSON.stringify(log).includes('amount 700 -> 900, note none -> Reel'));
    assert.equal((await payouts.myPayments(inf.userId)).total, 5900);
    assert.equal(await status(admin.cancelPayment(other.id, second.id, { reason: 'x' }, actor)), 404);
    await admin.cancelPayment(inf.id, second.id, { reason: 'Typed twice' }, actor);
    assert.equal(await status(admin.cancelPayment(inf.id, second.id, { reason: 'again' }, actor)), 409);
    assert.equal(await status(edit({ amount: 5 })), 409);
    const mine = await payouts.myPayments(inf.userId);
    assert.deepEqual([mine.total, mine.payments.length], [5000, 2]);
    assert.ok(!JSON.stringify(mine).includes(actor.email), 'influencers do not see which staff member recorded it');
    await prisma.user.delete({ where: { id: inf.userId } });
    const kept = await prisma.influencerPayment.findMany({ where: { reference: { contains: tag, mode: 'insensitive' } } });
    assert.deepEqual(kept.map((p) => [p.influencerId, p.payeeEmail.startsWith('inf-')]), [[null, true], [null, true]]);
  });

  it('an unused link can be deleted; one with results or of someone else cannot', async () => {
    const [inf, other] = [await approvedWithLink(`T${tag}E`), await approvedWithLink(`T${tag}F`)];
    assert.equal(await status(referrals.deleteMine(inf.userId, other.link.id)), 404);
    await referrals.click({ code: inf.link.code, visitorId: randomUUID(), userAgent: 'Mozilla/5.0 Chrome/143.0' });
    assert.equal(await status(referrals.deleteMine(inf.userId, inf.link.id)), 409);
    assert.deepEqual(await referrals.deleteMine(other.userId, other.link.id), { deleted: true });
    const unused = await admin.createLink(inf.id, { label: 'Unused' }, actor);
    await admin.deleteLink(unused.id, actor);
    assert.deepEqual((await referrals.overview(inf.id)).links.map((l) => l.id), [inf.link.id]);
  });

  it('a suspended login or another role stops the links; a stopped influencer has no visible or editable posts', async () => {
    const code = `T${tag}D`;
    const inf = await approvedWithLink(code);
    const click = () => referrals.click({ code, visitorId: randomUUID(), userAgent: 'Mozilla/5.0 Chrome/143.0' });
    await click();
    await prisma.user.update({ where: { id: inf.userId }, data: { status: 'SUSPENDED' } });
    assert.equal(await status(click()), 404);
    await prisma.user.update({ where: { id: inf.userId }, data: { status: 'ACTIVE' } });

    const feed = new FeedService(prisma as unknown as PrismaService, {} as any, notes.asService());
    const reader = { id: await signUp(), role: 'RUNNER' as const };
    const author = { id: inf.userId, role: 'INFLUENCER' as const };
    const post = await prisma.feedPost.create({ data: { authorId: inf.userId, body: 'hello' } });
    const plain = await prisma.feedPost.create({ data: { authorId: reader.id, body: 'no influencer profile' } });
    await feed.get(reader, post.id);
    await feed.get(author, plain.id);
    await admin.review(inf.id, { decision: 'suspend', reason: 'x' }, actor);
    assert.equal(await status(feed.get(reader, post.id)), 404);
    assert.equal(await status(feed.update(author, post.id, { body: 'changed' })), 403);
    await admin.review(inf.id, { decision: 'approve' }, actor);
    assert.equal((await feed.update(author, post.id, { body: 'changed' })).body, 'changed');

    await (admin as any).admin.updateUser(inf.userId, { role: 'RUNNER' }, actor);
    assert.equal((await prisma.influencer.findUniqueOrThrow({ where: { id: inf.id } })).status, 'removed');
    assert.equal(await status(click()), 404);
    assert.equal(await status(feed.get(reader, post.id)), 404);
  });

  it('a broken referral never blocks a sign-up', async () => {
    const broken = new UsersService(
      new Proxy(prisma, { get: (t, p) => (p === 'referralLink' ? { findFirst: async () => { throw new Error('db down'); } } : (t as any)[p]) }) as any,
      { anon: { auth: { signUp: async () => ({ data: { user: { id: randomUUID(), identities: [{}] }, session: null }, error: null }) } } } as any,
    );
    const { user } = await broken.createAccountAndRoleProfile({ ...account('ANYCODE'), role: 'RUNNER' }, async () => null);
    assert.ok(user.id);
  });

  it('staff can add an influencer, already approved; a plain INFLUENCER user gets an empty pending profile', async () => {
    const { id } = await admin.create({ account: account(), registration: registration({ socialAccounts: [{ platform: 'FACEBOOK', profile: 'page.one' }] }) }, actor);
    const d = await admin.detail(id);
    assert.equal(d.status, 'approved');
    assert.ok(d.socialAccounts[0].checkedAt);
    const acc = account();
    const created = await (admin as any).admin.createUser({ ...acc, phone: acc.mobile, role: 'INFLUENCER' }, actor);
    assert.equal((await service.me(created.id)).status, 'pending');
  });
});
