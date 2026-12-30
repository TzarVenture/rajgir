import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { FeedMediaService } from '../src/modules/feed/feed-media.service';
import { FeedReportsController } from '../src/modules/feed/feed-reports.controller';
import { FeedReportsService } from '../src/modules/feed/feed-reports.service';
import { FeedController } from '../src/modules/feed/feed.controller';
import { decodeCursor, encodeCursor, postContentProblem } from '../src/modules/feed/feed.rules';
import { FeedService } from '../src/modules/feed/feed.service';
import { call, startTestApp, type TestApp } from './support/app';

/** Who may call which feed route, through the real guard chain and validation. The behaviour itself is in feed.db.spec.ts. */
const stub = new Proxy({}, { get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : async () => ({ ok: true })) });
const ID = '11111111-1111-4111-8111-111111111111';

describe('feed rules', () => {
  it('allows text, up to 4 photos, one video or one link, never a mix', () => {
    assert.equal(postContentProblem('hi', [], false), null);
    assert.equal(postContentProblem('', ['IMAGE', 'IMAGE', 'IMAGE', 'IMAGE'], false), null);
    assert.equal(postContentProblem('', ['VIDEO'], false), null);
    assert.equal(postContentProblem('', [], true), null);
    assert.ok(postContentProblem('', [], false));
    assert.ok(postContentProblem('x', ['IMAGE'], true));
    assert.ok(postContentProblem('', ['VIDEO', 'IMAGE'], false));
    assert.ok(postContentProblem('', Array(5).fill('IMAGE'), false));
  });

  it('round-trips a page cursor and refuses anything else', () => {
    const row = { createdAt: new Date('2026-01-02T03:04:05.678Z'), id: ID };
    assert.deepEqual(decodeCursor(encodeCursor(row)), row);
    assert.equal(decodeCursor('nonsense'), null);
    assert.equal(decodeCursor(Buffer.from('2026-01-01|not-an-id').toString('base64url')), null);
  });
});

describe('feed access', () => {
  let app: TestApp;
  const tokens: Record<string, string> = {};
  const approved = new Set<string>();

  before(async () => {
    app = await startTestApp({
      controllers: [FeedController, FeedReportsController],
      providers: [FeedService, FeedMediaService, FeedReportsService].map((provide) => ({ provide, useValue: stub })),
    });
    Object.assign(app.prisma, { influencer: { findUnique: async ({ where }: any) => ({ status: approved.has(where.userId) ? 'approved' : 'pending' }) } });
    for (const role of ['INFLUENCER', 'RUNNER', 'SUPER_ADMIN']) {
      const email = `${role.toLowerCase()}@example.com`;
      const auth = app.supabase.addAuthUser(email, 'x');
      app.prisma.addUser({ email, supabaseAuthId: auth.id, role, status: 'ACTIVE' });
      if (role === 'INFLUENCER') approved.add(app.prisma.users[app.prisma.users.length - 1].id);
      tokens[role] = app.supabase.issueSession(auth.id).access_token;
    }
  });

  after(async () => {
    await app.close();
  });

  const as = (role: string, method: string, path: string, body?: unknown) => call(app, method, path, { token: tokens[role], body });

  it('needs a session to read', async () => {
    assert.equal((await call(app, 'GET', '/feed')).status, 401);
    assert.equal((await as('RUNNER', 'GET', '/feed')).status, 200);
  });

  it('lets only influencers publish and upload', async () => {
    for (const role of ['RUNNER', 'SUPER_ADMIN']) {
      assert.equal((await as(role, 'POST', '/feed', { body: 'hi' })).status, 403, role);
      assert.equal((await as(role, 'POST', '/feed/media', {})).status, 403, role);
    }
    assert.equal((await as('INFLUENCER', 'POST', '/feed', { body: 'hi' })).status, 201);
  });

  it('an influencer who is not approved can read but not publish or upload', async () => {
    const before = [...approved];
    approved.clear();
    try {
      assert.equal((await as('INFLUENCER', 'POST', '/feed', { body: 'hi' })).status, 403);
      assert.equal((await as('INFLUENCER', 'POST', '/feed/media', {})).status, 403);
      assert.equal((await as('INFLUENCER', 'GET', '/feed')).status, 200);
    } finally {
      before.forEach((id) => approved.add(id));
    }
  });

  it('lets every member interact', async () => {
    assert.equal((await as('RUNNER', 'PUT', `/feed/${ID}/like`)).status, 200);
    assert.equal((await as('RUNNER', 'POST', `/feed/${ID}/share`)).status, 200);
    assert.equal((await as('RUNNER', 'POST', `/feed/${ID}/comments`, { body: 'hi' })).status, 201);
    assert.equal((await as('RUNNER', 'POST', `/feed/${ID}/report`, { reason: 'spam' })).status, 200);
  });

  it('keeps moderation for super admins', async () => {
    assert.equal((await as('INFLUENCER', 'GET', '/admin/feed-reports')).status, 403);
    assert.equal((await as('SUPER_ADMIN', 'GET', '/admin/feed-reports')).status, 200);
  });

  it('validates what is sent', async () => {
    assert.equal((await as('INFLUENCER', 'POST', '/feed', { body: 'x'.repeat(3001) })).status, 400);
    assert.equal((await as('INFLUENCER', 'POST', '/feed', { body: 'hi', authorId: ID })).status, 400);
    assert.equal((await as('INFLUENCER', 'POST', '/feed', { mediaIds: Array(5).fill(ID) })).status, 400);
    assert.equal((await as('RUNNER', 'POST', `/feed/${ID}/report`, { reason: 'boring' })).status, 400);
    assert.equal((await as('RUNNER', 'GET', '/feed/not-an-id')).status, 400);
  });
});
