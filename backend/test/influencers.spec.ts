import { after, afterEach, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { generateReferralCode, isBotUserAgent, normalizeReferralCode, parseSocialProfile, type Platform } from '../src/modules/influencers/influencers.rules';
import { YouTubeFetcher } from '../src/modules/influencers/youtube.fetcher';
import { mergePayoutDetails, maskTail, paidOnDate } from '../src/modules/influencers/payouts.rules';
import { InfluencersAdminController } from '../src/modules/influencers/influencers-admin.controller';
import { InfluencersAdminService } from '../src/modules/influencers/influencers-admin.service';
import { InfluencersController } from '../src/modules/influencers/influencers.controller';
import { InfluencersService } from '../src/modules/influencers/influencers.service';
import { PayoutsService } from '../src/modules/influencers/payouts.service';
import { ReferralsService } from '../src/modules/influencers/referrals.service';
import { call, startTestApp, type TestApp } from './support/app';

const good = (platform: Platform, input: string) => {
  const r = parseSocialProfile(platform, input);
  assert.ok(r.ok === true, `${input}: ${r.ok === false ? r.error : ''}`);
  return r.ok === true ? [r.handle, r.url] : [];
};

describe('social profile links', () => {
  it('gives one clean link for every way of writing the same profile', () => {
    for (const input of ['PatnaRunner', '@patnarunner', 'instagram.com/patnarunner', 'https://www.instagram.com/PatnaRunner/?igsh=abc', 'https://m.instagram.com/patnarunner/reels/']) {
      assert.deepEqual(good('INSTAGRAM', input), ['patnarunner', 'https://www.instagram.com/patnarunner/']);
    }
    for (const input of ['@RunBihar', 'youtube.com/@runbihar', 'https://www.youtube.com/@RunBihar/videos?x=1']) {
      assert.deepEqual(good('YOUTUBE', input), ['@runbihar', 'https://www.youtube.com/@runbihar']);
    }
    const id = `UC${'aB3_-'.repeat(4)}xy`;
    assert.deepEqual(good('YOUTUBE', `https://youtube.com/channel/${id}`), [`channel/${id}`, `https://www.youtube.com/channel/${id}`]);
    assert.deepEqual(good('FACEBOOK', 'https://m.facebook.com/profile.php?id=100012345678&ref=x'), ['100012345678', 'https://www.facebook.com/profile.php?id=100012345678']);
    assert.deepEqual(good('FACEBOOK', 'fb.com/Rajgir.Runs'), ['rajgir.runs', 'https://www.facebook.com/rajgir.runs']);
    assert.deepEqual(good('X', 'https://twitter.com/Runner_1'), ['runner_1', 'https://x.com/runner_1']);
    assert.deepEqual(good('STRAVA', 'https://www.strava.com/athletes/123'), ['athletes/123', 'https://www.strava.com/athletes/123']);
    assert.deepEqual(good('WEBSITE', 'http://www.myblog.in/Runs/?a=1'), ['myblog.in/runs', 'https://www.myblog.in/Runs']);
  });

  it('refuses posts, other sites and unsafe addresses', () => {
    const bad: Array<[Platform, string]> = [
      ['INSTAGRAM', 'https://www.instagram.com/p/Cabc/'],
      ['INSTAGRAM', 'https://evil.com/patnarunner'],
      ['INSTAGRAM', 'https://instagram.com.evil.com/patnarunner'],
      ['INSTAGRAM', 'javascript:alert(1)'],
      ['INSTAGRAM', 'two words'],
      ['INSTAGRAM', ''],
      ['YOUTUBE', 'https://www.youtube.com/watch?v=abc'],
      ['FACEBOOK', 'https://www.facebook.com/share/abc/'],
      ['X', 'https://x.com/home'],
      ['WEBSITE', 'javascript:alert(1)'],
      ['WEBSITE', 'https://user:pass@site.com'],
      ['WEBSITE', 'http://localhost:4000'],
      ['WEBSITE', 'http://127.0.0.1/x'],
    ];
    for (const [platform, input] of bad) assert.equal(parseSocialProfile(platform, input).ok, false, `${platform} ${input}`);
  });
});

describe('referral codes and visitors', () => {
  it('normalises codes and refuses odd ones', () => {
    assert.equal(normalizeReferralCode(' ravi10 '), 'RAVI10');
    for (const bad of ['', null, undefined, 'abc', '-abcd', 'a b c d', 'x'.repeat(25), '../etc']) assert.equal(normalizeReferralCode(bad), null, String(bad));
  });

  it('makes valid codes from any name', () => {
    for (const name of ['Ravi Kumar', 'रवि', '', '@@@', 'The Very Long Creator Name']) assert.ok(normalizeReferralCode(generateReferralCode(name)), name);
  });

  it('tells preview bots from people, including in-app browsers', () => {
    for (const ua of ['', 'facebookexternalhit/1.1', 'WhatsApp/2.23.20', 'TelegramBot (like TwitterBot)', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'curl/8.0']) assert.equal(isBotUserAgent(ua), true, ua);
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0.0',
      'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 [FBAN/EMA;FBAV/400]',
      'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
    ]) assert.equal(isBotUserAgent(ua), false, ua);
  });
});

describe('YouTube numbers', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.YOUTUBE_API_KEY;
  });
  const answer = (body: unknown, status = 200) => {
    const calls: Array<{ url: string; key: string }> = [];
    process.env.YOUTUBE_API_KEY = 'test-key';
    globalThis.fetch = (async (url: string, init: any) => {
      calls.push({ url: String(url), key: init.headers['x-goog-api-key'] });
      return new Response(JSON.stringify(body), { status });
    }) as any;
    return calls;
  };

  it('reads the public figures and keeps the key out of the address', async () => {
    const calls = answer({ items: [{ snippet: { title: 'Run Bihar', thumbnails: { medium: { url: 'https://yt3.ggpht.com/a.jpg' } } }, statistics: { subscriberCount: '45200', viewCount: '9000000000', videoCount: '12' } }] });
    assert.deepEqual(await new YouTubeFetcher().fetch('@runbihar'), {
      status: 'ok',
      channel: { displayName: 'Run Bihar', avatarUrl: 'https://yt3.ggpht.com/a.jpg', followers: 45200, totalViews: 9000000000, videoCount: 12 },
    });
    assert.match(calls[0].url, /forHandle=%40runbihar/);
    assert.ok(!calls[0].url.includes('test-key'));
    assert.equal(calls[0].key, 'test-key');
  });

  it('reports hidden, missing and unavailable', async () => {
    answer({ items: [{ snippet: {}, statistics: { hiddenSubscriberCount: true, subscriberCount: '0' } }] });
    const hidden = await new YouTubeFetcher().fetch('@a');
    assert.ok(hidden.status === 'ok' && hidden.channel.followers === null);
    answer({ items: [] });
    assert.equal((await new YouTubeFetcher().fetch('@a')).status, 'not_found');
    answer({}, 403);
    assert.equal((await new YouTubeFetcher().fetch('@a')).status, 'unavailable');
    globalThis.fetch = (async () => { throw new Error('down'); }) as any;
    assert.equal((await new YouTubeFetcher().fetch('@a')).status, 'unavailable');
    delete process.env.YOUTUBE_API_KEY;
    assert.equal((await new YouTubeFetcher().fetch('@a')).status, 'unavailable');
  });
});

describe('payment details', () => {
  const upi = { accountHolder: ' Ravi  Kumar ', upiId: 'Ravi.K@OkBank', pan: 'abcde1234f' };
  const bank = { accountHolder: 'Ravi', accountNumber: '1234 5678 9012', ifsc: 'sbin0001234', bankName: 'SBI', pan: 'ABCDE1234F' };
  const ok = (input: Parameters<typeof mergePayoutDetails>[0], saved: Parameters<typeof mergePayoutDetails>[1] = null) => {
    const r = mergePayoutDetails(input, saved);
    assert.ok(r.ok === true, r.ok === false ? r.error : '');
    return r.ok === true ? r.details : assert.fail();
  };

  it('accepts UPI or a bank account and cleans the values', () => {
    assert.deepEqual(ok(upi), { accountHolder: 'Ravi Kumar', upiId: 'ravi.k@okbank', accountNumber: null, ifsc: null, bankName: null, pan: 'ABCDE1234F' });
    assert.deepEqual(ok(bank), { accountHolder: 'Ravi', upiId: null, accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: 'SBI', pan: 'ABCDE1234F' });
  });

  it('refuses incomplete or wrong details', () => {
    for (const input of [
      {}, { ...upi, pan: '' }, { ...upi, pan: 'ABC' }, { ...upi, accountHolder: ' ' }, { ...upi, upiId: 'ravi' }, { ...upi, upiId: 'test@gmail.com' }, { ...upi, upiId: '' },
      { ...bank, ifsc: '' }, { ...bank, ifsc: 'SBIN1001234' }, { ...bank, accountNumber: '1234' }, { ...bank, accountNumber: '••••••••9012' }, { ...bank, bankName: '' }, { ...upi, bankName: 'SBI' },
    ]) assert.equal(mergePayoutDetails(input, null).ok, false, JSON.stringify(input));
  });

  it('keeps what is left out and clears what is emptied', () => {
    const saved = ok(bank);
    assert.equal(ok({ upiId: 'ravi@okbank' }, saved).accountNumber, '123456789012');
    assert.deepEqual(ok({ upiId: 'ravi@okbank', accountNumber: '', ifsc: '', bankName: '' }, saved).accountNumber, null);
    assert.equal(mergePayoutDetails({ accountNumber: '' }, saved).ok, false);
    const oldMistake = { ...saved, upiId: 'test@gmail.com' };
    assert.equal(ok({ bankName: 'State Bank' }, oldMistake).bankName, 'State Bank');
    assert.equal(mergePayoutDetails({ upiId: 'test@gmail.com' }, oldMistake).ok, false);
  });

  it('masks numbers and checks the payment day in India', () => {
    assert.equal(maskTail('123456789012'), '••••••••9012');
    assert.equal(maskTail(null), null);
    const now = new Date('2027-01-14T20:00:00Z'); // already the 15th in India
    assert.ok(paidOnDate('2027-01-15', now));
    for (const day of ['2027-01-16', '2026-02-30', '15-01-2027', '', '1999-01-01']) assert.equal(paidOnDate(day, now), null, day);
  });
});

describe('who may see and record payments', () => {
  const stub = new Proxy({}, { get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : async () => ({ ok: true })) });
  const ID = '11111111-1111-4111-8111-111111111111';
  const payment = { amount: 5000, paidOn: '2026-01-15', method: 'UPI', reference: 'UTR1' };
  const tokens: Record<string, string> = {};
  let app: TestApp;

  before(async () => {
    app = await startTestApp({
      controllers: [InfluencersController, InfluencersAdminController],
      providers: [InfluencersService, InfluencersAdminService, ReferralsService, PayoutsService].map((provide) => ({ provide, useValue: stub })),
    });
    for (const role of ['INFLUENCER', 'RUNNER', 'ORGANIZER', 'SUPER_ADMIN']) {
      const email = `${role.toLowerCase()}@example.com`;
      const auth = app.supabase.addAuthUser(email, 'x');
      app.prisma.addUser({ email, supabaseAuthId: auth.id, role, status: 'ACTIVE' });
      tokens[role] = app.supabase.issueSession(auth.id).access_token;
    }
  });
  after(() => app.close());

  const as = async (role: string, method: string, path: string, body?: unknown) => (await call(app, method, path, { token: tokens[role], body })).status;

  it('payment details belong to the influencer', async () => {
    assert.equal((await call(app, 'GET', '/influencers/me/payout-details')).status, 401);
    for (const [method, path] of [['GET', '/influencers/me/payout-details'], ['PUT', '/influencers/me/payout-details'], ['GET', '/influencers/me/payments'], ['DELETE', '/influencers/me/payout-details']]) {
      const body = method === 'PUT' ? { upiId: 'a1@okbank' } : undefined;
      assert.equal(await as('INFLUENCER', method, path, body), 200, path);
      for (const role of ['RUNNER', 'SUPER_ADMIN']) assert.equal(await as(role, method, path, body), 403, `${role} ${path}`);
    }
    assert.equal(await as('INFLUENCER', 'PUT', '/influencers/me/payout-details', { influencerId: ID }), 400);
  });

  it('only a super admin records or cancels payments, with valid values', async () => {
    const path = `/admin/influencers/${ID}/payments`;
    for (const role of ['INFLUENCER', 'RUNNER', 'ORGANIZER']) {
      assert.equal(await as(role, 'GET', `/admin/influencers/${ID}`), 403, role);
      assert.equal(await as(role, 'POST', path, payment), 403, role);
      assert.equal(await as(role, 'POST', `${path}/${ID}/cancel`, { reason: 'x' }), 403, role);
      assert.equal(await as(role, 'PATCH', `${path}/${ID}`, { amount: 1 }), 403, role);
      assert.equal(await as(role, 'DELETE', `/admin/influencers/referral-links/${ID}`), 403, role);
    }
    assert.equal(await as('SUPER_ADMIN', 'POST', path, payment), 201);
    assert.equal(await as('SUPER_ADMIN', 'POST', `${path}/${ID}/cancel`, { reason: 'x' }), 200);
    assert.equal(await as('SUPER_ADMIN', 'PATCH', `${path}/${ID}`, { amount: 10 }), 200);
    assert.equal(await as('SUPER_ADMIN', 'PATCH', `${path}/${ID}`, { amount: 0 }), 400);
    for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 10.5 }, { method: 'CASH' }, { reference: '' }]) assert.equal(await as('SUPER_ADMIN', 'POST', path, { ...payment, ...bad }), 400, JSON.stringify(bad));
  });
});
