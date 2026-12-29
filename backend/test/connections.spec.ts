import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ConnectionsController } from '../src/modules/connections/connections.controller';
import { connectionState, searchWords } from '../src/modules/connections/connections.rules';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { StatusReportsController } from '../src/modules/statuses/status-reports.controller';
import { StatusReportsService } from '../src/modules/statuses/status-reports.service';
import { StatusesController } from '../src/modules/statuses/statuses.controller';
import { MAX_LINK_SECONDS, linkSeconds, orderPeople } from '../src/modules/statuses/statuses.rules';
import { StatusesService } from '../src/modules/statuses/statuses.service';
import { call, startTestApp, type TestApp } from './support/app';

/** Who may call the connect and status routes, through the real guards and validation. The behaviour is in runner-connect.db.spec.ts. */
const stub = new Proxy({}, { get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : async () => ({ ok: true })) });
const ID = '11111111-1111-4111-8111-111111111111';

describe('connect and status rules', () => {
  it('searches from two characters, with at most three words', () => {
    assert.deepEqual(searchWords(' a '), []);
    assert.deepEqual(searchWords('  Ravi   Kumar '), ['Ravi', 'Kumar']);
    assert.equal(searchWords('a b c d e').length, 3);
  });

  it('reads one row between two runners the same from both sides once accepted', () => {
    const asked = (status: 'PENDING' | 'ACCEPTED') => [{ followerId: 'a', status }];
    assert.equal(connectionState('a', asked('PENDING')), 'REQUESTED');
    assert.equal(connectionState('b', asked('PENDING')), 'INCOMING');
    assert.equal(connectionState('a', asked('ACCEPTED')), 'CONNECTED');
    assert.equal(connectionState('b', asked('ACCEPTED')), 'CONNECTED');
    assert.equal(connectionState('a', []), 'NONE');
  });

  it('gives a link at most an hour, and never past the expiry', () => {
    const now = new Date('2026-12-29T10:00:00Z');
    assert.equal(linkSeconds(new Date('2026-12-30T10:00:00Z'), now), MAX_LINK_SECONDS);
    assert.equal(linkSeconds(new Date('2026-12-29T10:05:00Z'), now), 300);
    assert.equal(linkSeconds(new Date('2026-12-29T09:00:00Z'), now), 1);
  });

  it('puts people with something new first, then the latest', () => {
    const row = (id: string, hasUnseen: boolean, latestAt: string) => ({ id, hasUnseen, latestAt });
    const list = [row('seen-new', false, '2026-12-29T12'), row('unseen-old', true, '2026-12-29T01'), row('unseen-new', true, '2026-12-29T09')];
    assert.deepEqual(orderPeople(list).map((p) => p.id), ['unseen-new', 'unseen-old', 'seen-new']);
  });
});

describe('connect and status access', () => {
  let app: TestApp;
  const tokens: Record<string, string> = {};

  before(async () => {
    app = await startTestApp({
      controllers: [ConnectionsController, StatusesController, StatusReportsController],
      providers: [ConnectionsService, StatusesService, StatusReportsService].map((provide) => ({ provide, useValue: stub })),
    });
    for (const role of ['RUNNER', 'VENDOR', 'INFLUENCER', 'SUPER_ADMIN']) {
      const email = `${role.toLowerCase()}@example.com`;
      const auth = app.supabase.addAuthUser(email, 'x');
      app.prisma.addUser({ email, supabaseAuthId: auth.id, role, status: 'ACTIVE' });
      tokens[role] = app.supabase.issueSession(auth.id).access_token;
    }
  });

  after(async () => {
    await app.close();
  });

  const as = (role: string, method: string, path: string, body?: unknown) => call(app, method, path, { token: tokens[role], body });

  it('is for runner accounts only', async () => {
    const routes: Array<[string, string, unknown?]> = [
      ['GET', '/connections/summary'],
      ['GET', '/connections/search?q=ravi'],
      ['GET', '/connections/requests'],
      ['PUT', `/connections/${ID}`],
      ['DELETE', `/connections/${ID}`],
      ['PUT', `/connections/requests/${ID}`],
      ['GET', '/connections/connections'],
      ['PUT', `/connections/${ID}/block`],
      ['GET', '/statuses'],
      ['PUT', `/statuses/${ID}/view`],
      ['DELETE', `/statuses/${ID}`],
    ];
    for (const [method, path, body] of routes) {
      assert.equal((await call(app, method, path, { body })).status, 401, `${method} ${path} without a session`);
      assert.equal((await as('RUNNER', method, path, body)).status, 200, `${method} ${path} as a runner`);
      for (const role of ['VENDOR', 'INFLUENCER', 'SUPER_ADMIN']) assert.equal((await as(role, method, path, body)).status, 403, `${method} ${path} as ${role}`);
    }
    assert.equal((await as('RUNNER', 'POST', '/statuses', { body: 'hi', background: 'gold' })).status, 201);
    assert.equal((await as('VENDOR', 'POST', '/statuses', { body: 'hi' })).status, 403);
  });

  it('refuses bad input', async () => {
    assert.equal((await as('RUNNER', 'GET', '/connections/search')).status, 400);
    assert.equal((await as('RUNNER', 'PUT', '/connections/not-an-id')).status, 400);
    assert.equal((await as('RUNNER', 'POST', '/statuses', { body: 'x'.repeat(501) })).status, 400);
    assert.equal((await as('RUNNER', 'POST', '/statuses', { body: 'x', background: 'url(evil)' })).status, 400);
    assert.equal((await as('RUNNER', 'POST', `/statuses/${ID}/report`, { reason: 'because' })).status, 400);
  });

  it('keeps the review of reports for super admins', async () => {
    assert.equal((await as('RUNNER', 'GET', '/admin/status-reports')).status, 403);
    assert.equal((await as('SUPER_ADMIN', 'GET', '/admin/status-reports')).status, 200);
    assert.equal((await as('SUPER_ADMIN', 'PATCH', `/admin/status-reports/${ID}/resolve`, { action: 'REMOVE' })).status, 200);
    assert.equal((await as('SUPER_ADMIN', 'PATCH', `/admin/status-reports/${ID}/resolve`, { action: 'BURN' })).status, 400);
  });
});
