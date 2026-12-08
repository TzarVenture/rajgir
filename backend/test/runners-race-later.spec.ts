import { after, before, beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { RunnersController } from '../src/modules/runners/runners.controller';
import { RunnersService } from '../src/modules/runners/runners.service';
import { call, startTestApp, type TestApp } from './support/app';

/**
 * HTTP contract of "choose my race later": the registration form either names a race or says
 * raceLater, and a runner without a race picks one later through POST /runners/me/race (runners
 * only). The service itself is exercised against a real PostgreSQL in runners-race-later.db.spec.ts.
 */

const details = {
  dateOfBirth: '1995-08-15',
  gender: 'Female',
  bloodGroup: 'B+',
  tshirtSize: 'M',
  bibName: 'ASHA',
  emergencyName: 'Ravi Verma',
  emergencyRelation: 'Spouse',
  emergencyPhone: '9876543211',
  city: 'Patna',
  state: 'Bihar',
  pincode: '800001',
  waiverAgreed: true,
};

describe('runner registration: race now or later (HTTP layer)', () => {
  const seen: Array<{ method: string; args: unknown[] }> = [];
  const recorder = {
    registerRunner: async (...args: unknown[]) => (seen.push({ method: 'registerRunner', args }), { success: true }),
    chooseRace: async (...args: unknown[]) => (seen.push({ method: 'chooseRace', args }), { success: true }),
  };
  let app: TestApp;
  const tokens: Record<string, string> = {};

  async function signIn(email: string, role: string | null) {
    const auth = app.supabase.addAuthUser(email, 'correct-horse');
    app.prisma.addUser({ email, supabaseAuthId: auth.id, role, status: 'ACTIVE', phone: null });
    const res = await call(app, 'POST', '/auth/login', { body: { identifier: email, password: 'correct-horse' } });
    assert.equal(res.status, 200, `login ${email}`);
    return res.body.session.accessToken as string;
  }

  before(async () => {
    app = await startTestApp({ controllers: [RunnersController], providers: [{ provide: RunnersService, useValue: recorder }] });
    tokens.newcomer = await signIn('new@example.com', null);
    tokens.runner = await signIn('runner@example.com', 'RUNNER');
    tokens.volunteer = await signIn('vol@example.com', 'VOLUNTEER');
  });
  after(async () => {
    await app.close();
  });
  beforeEach(() => {
    seen.length = 0;
  });

  it('a registration names a race, or says raceLater', async () => {
    const neither = await call(app, 'POST', '/runners/register', { token: tokens.newcomer, body: details });
    assert.equal(neither.status, 400);
    assert.match(JSON.stringify(neither.body), /Choose a race category, or choose to pick your race later/);

    assert.equal((await call(app, 'POST', '/runners/register', { token: tokens.newcomer, body: { ...details, categoryDistance: '21.1 KM' } })).status, 201);
    assert.equal((await call(app, 'POST', '/runners/register', { token: tokens.newcomer, body: { ...details, raceLater: true } })).status, 201);
    assert.deepEqual(
      seen.map((s) => ({ ...(s.args[1] as object) })),
      [
        { ...details, categoryDistance: '21.1 KM' },
        { ...details, raceLater: true },
      ],
    );
  });

  it('choosing a race later needs a session and a runner account', async () => {
    assert.equal((await call(app, 'POST', '/runners/me/race', { body: { categoryDistance: '10 KM' } })).status, 401);
    assert.equal((await call(app, 'POST', '/runners/me/race', { token: tokens.volunteer, body: { categoryDistance: '10 KM' } })).status, 403);
    assert.equal(seen.length, 0);
  });

  it('choosing a race takes the race choices only (prices and personal details are not accepted)', async () => {
    assert.equal((await call(app, 'POST', '/runners/me/race', { token: tokens.runner, body: {} })).status, 400);
    assert.equal((await call(app, 'POST', '/runners/me/race', { token: tokens.runner, body: { categoryDistance: '10 KM', netAmount: 1 } })).status, 400);
    assert.equal((await call(app, 'POST', '/runners/me/race', { token: tokens.runner, body: { categoryDistance: '10 KM', bibName: 'X' } })).status, 400);
    assert.equal((await call(app, 'POST', '/runners/me/race', { token: tokens.runner, body: { categoryDistance: '10 KM', estimatedFinishTime: '9h' } })).status, 400);

    const ok = await call(app, 'POST', '/runners/me/race', {
      token: tokens.runner,
      body: { categoryDistance: '10 KM', selectedAddons: ['hoodie'], couponCode: 'EARLYBIRD', estimatedFinishTime: '0:55' },
    });
    assert.equal(ok.status, 201);
    assert.equal(seen.length, 1);
    assert.deepEqual({ ...(seen[0].args[1] as object) }, { categoryDistance: '10 KM', selectedAddons: ['hoodie'], couponCode: 'EARLYBIRD', estimatedFinishTime: '0:55' });
  });
});
