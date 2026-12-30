import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { readdirSync } from 'fs';
import { join } from 'path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { AuthController } from '../src/modules/auth/auth.controller';

/**
 * Inventory of every route that works WITHOUT a session. Authentication is global and deny-by-default,
 * so this list is the complete public surface of the API. A route appearing here unexpectedly (or a
 * public one becoming protected and breaking sign-in) fails this test.
 */
const EXPECTED_PUBLIC = [
  'GET /auth/config',
  'GET /health',
  'POST /auth/check-availability',
  'POST /auth/forgot-password',
  'POST /auth/login',
  'POST /auth/refresh',
  'POST /auth/resend-verification',
  'POST /auth/reset-password',
  'POST /auth/signup',
  'POST /auth/verify-email',
  // Razorpay calls this without a session; it is authenticated by the HMAC signature over the raw body.
  'POST /payments/webhook',
  // Public race categories for the home page, races page and registration forms (read-only).
  'GET /events',
  // Course maps of the open races for the home page Route Map (read-only; route, points and a Google Maps link).
  'GET /events/routes',
  // Bootstrap of the first Super Admin; guarded by ADMIN_SETUP_KEY, a 5/min rate limit and (in production) only while none exists.
  'POST /auth/admin-setup',
  // Staged sign-up (commit 594d0e5): the account and the role registration are created together, so
  // these run before a session exists. Each validates its whole body and creates the account itself.
  'POST /runners/register-with-account',
  'POST /volunteers/register-with-account',
  'POST /influencers/register-with-account',
  'POST /registrations/:type/register-with-account',
  // Only says whether YouTube numbers are fetched automatically (no data, no key).
  'GET /influencers/options',
  // Counts an opened influencer link (/r/CODE) and returns the page on this site it leads to.
  'POST /referrals/click',
  // Published results, photos, videos, press releases and press kit for the public website (read-only;
  // the services return only PUBLISHED content and nothing internal).
  'GET /content/event',
  'GET /content/media',
  'GET /content/results',
  'GET /content/albums',
  'GET /content/albums/:slug',
  'GET /content/videos',
  'GET /content/photos/by-bib/:bib',
  'GET /content/press-kit',
  'GET /content/press',
  'GET /content/press/:slug',
  'GET /content/results/search',
  'GET /content/results/entry/:id',
  'GET /content/results/:distance',
  // Approved tourism packages for the public Tourism page (read-only; booking needs a session).
  'GET /tourism/meta',
  'GET /tourism/packages',
  'GET /tourism/packages/:id',
  'GET /tourism/partners/:id',
  // Public late-entry runner appeal submission & lookup (before creating an account).
  'GET /runners/appeals/by-email',
  'POST /runners/appeals',
];

/** Every controller class compiled under src/modules. Discovered from disk so new controllers are covered automatically. */
function loadControllers(): Function[] {
  const modulesDir = join(__dirname, '..', 'src', 'modules');
  const controllers: Function[] = [];
  for (const dir of readdirSync(modulesDir)) {
    for (const file of readdirSync(join(modulesDir, dir))) {
      if (!file.endsWith('.controller.js')) continue;
      const exported = require(join(modulesDir, dir, file));
      for (const value of Object.values(exported)) {
        if (typeof value === 'function' && Reflect.hasMetadata(PATH_METADATA, value)) controllers.push(value as Function);
      }
    }
  }
  return controllers;
}

function routes() {
  const out: { route: string; isPublic: boolean }[] = [];
  for (const controller of loadControllers()) {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller)).replace(/^\/|\/$/g, '');
    const classPublic = Boolean(Reflect.getMetadata(IS_PUBLIC_KEY, controller));
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = controller.prototype[name];
      if (name === 'constructor' || typeof handler !== 'function' || !Reflect.hasMetadata(METHOD_METADATA, handler)) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)];
      const path = String(Reflect.getMetadata(PATH_METADATA, handler)).replace(/^\/|\/$/g, '');
      const route = `${method} /${[base, path].filter(Boolean).join('/')}`;
      out.push({ route, isPublic: classPublic || Boolean(Reflect.getMetadata(IS_PUBLIC_KEY, handler)) });
    }
  }
  return out;
}

describe('route exposure', () => {
  it('only the expected routes are public', () => {
    const actual = routes().filter((r) => r.isPublic).map((r) => r.route).sort();
    assert.deepEqual(actual, [...EXPECTED_PUBLIC].sort());
  });

  it('discovers the protected surface too (sanity check that controllers were loaded)', () => {
    const protectedRoutes = routes().filter((r) => !r.isPublic).map((r) => r.route);
    for (const route of ['GET /auth/me', 'POST /auth/logout', 'POST /runners/register', 'POST /runners/me/race', 'GET /admin/overview', 'GET /registrations/me']) {
      assert.ok(protectedRoutes.includes(route), `${route} must require a session`);
    }
  });

  it('the sign-up availability check is public but tightly rate-limited (it reveals whether an email is registered)', () => {
    assert.ok(routes().some((r) => r.route === 'POST /auth/check-availability' && r.isPublic));
    const limit = Reflect.getMetadata('THROTTLER:LIMITdefault', AuthController.prototype.checkAvailability);
    assert.ok(typeof limit === 'number' && limit <= 20, 'must be throttled to at most 20 requests per minute');
  });
});
