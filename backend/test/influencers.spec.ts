import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { generateReferralCode, isBotUserAgent, normalizeReferralCode, parseSocialProfile, type Platform } from '../src/modules/influencers/influencers.rules';
import { YouTubeFetcher } from '../src/modules/influencers/youtube.fetcher';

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
