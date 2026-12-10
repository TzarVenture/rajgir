import 'reflect-metadata';
import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { Controller, Get } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Public } from '../src/common/decorators/public.decorator';
import { apiDocsConfig, basicAuth } from '../src/common/http/api-docs';
import { mapPrismaError } from '../src/common/http/prisma-error.filter';
import { call, startTestApp, type TestApp } from './support/app';

function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('db error', { code, clientVersion: '5.22.0', meta });
}

@Controller('probe-db')
class ProbeDbController {
  @Public()
  @Get('too-long')
  tooLong() {
    throw prismaError('P2000', { column_name: 'first_name' });
  }

  @Public()
  @Get('duplicate')
  duplicate() {
    throw prismaError('P2002', { target: ['email'] });
  }

  @Public()
  @Get('unknown')
  unknown() {
    throw prismaError('P2034');
  }
}

describe('API docs are never public', () => {
  it('are off in production, whatever else is set', () => {
    const cfg = apiDocsConfig({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true', SWAGGER_USER: 'docs', SWAGGER_PASSWORD: 'a-very-long-secret' });
    assert.equal(cfg.enabled, false);
  });

  it('are off unless explicitly enabled', () => {
    assert.equal(apiDocsConfig({ NODE_ENV: 'development' }).enabled, false);
  });

  it('need a user and a password of at least 12 characters', () => {
    assert.equal(apiDocsConfig({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true', SWAGGER_USER: 'docs', SWAGGER_PASSWORD: 'short' }).enabled, false);
    assert.equal(apiDocsConfig({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true', SWAGGER_PASSWORD: 'a-very-long-secret' }).enabled, false);
    const ok = apiDocsConfig({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true', SWAGGER_USER: 'docs', SWAGGER_PASSWORD: 'a-very-long-secret' });
    assert.equal(ok.enabled, true);
  });

  it('basic auth lets the right credentials through and refuses the rest', () => {
    const guard = basicAuth('docs', 'a-very-long-secret');
    const run = (authorization?: string) => {
      let status = 200;
      let passed = false;
      const res = {
        setHeader: () => undefined,
        status(code: number) {
          status = code;
          return { send: () => undefined };
        },
      };
      guard({ headers: authorization ? { authorization } : {} } as never, res as never, () => {
        passed = true;
      });
      return passed ? 200 : status;
    };
    const b64 = (s: string) => `Basic ${Buffer.from(s).toString('base64')}`;
    assert.equal(run(b64('docs:a-very-long-secret')), 200);
    assert.equal(run(b64('docs:wrong-password-xx')), 401);
    assert.equal(run(b64('other:a-very-long-secret')), 401);
    assert.equal(run('Bearer abc'), 401);
    assert.equal(run(), 401);
  });
});

describe('database errors become clear HTTP answers', () => {
  it('maps the common Prisma error codes', () => {
    assert.deepEqual(mapPrismaError(prismaError('P2000', { column_name: 'first_name' })), {
      status: 400,
      code: 'VALUE_TOO_LONG',
      message: 'First name is too long. Please shorten it and try again.',
    });
    assert.equal(mapPrismaError(prismaError('P2000', { column_name: '(not available)' }))?.message, 'One of the values is too long. Please shorten it and try again.');
    assert.equal(mapPrismaError(prismaError('P2002', { target: ['email'] }))?.message, 'Email is already in use.');
    assert.equal(mapPrismaError(prismaError('P2002', { target: 'users_email_key' }))?.message, 'This record already exists.');
    assert.equal(mapPrismaError(prismaError('P2025'))?.status, 404);
    assert.equal(mapPrismaError(prismaError('P2003'))?.status, 409);
    assert.equal(mapPrismaError(prismaError('P2034')), null);
  });
});

describe('HTTP pipeline', () => {
  let app: TestApp;
  before(async () => {
    app = await startTestApp({ controllers: [ProbeDbController] });
  });
  after(() => app.close());

  it('turns a too-long value into a 400 with the field name', async () => {
    const res = await call(app, 'GET', '/probe-db/too-long');
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'VALUE_TOO_LONG');
    assert.match(res.body.message, /First name is too long/);
  });

  it('turns a duplicate into a 409', async () => {
    const res = await call(app, 'GET', '/probe-db/duplicate');
    assert.equal(res.status, 409);
  });

  it('keeps unexpected database errors as a plain 500 without details', async () => {
    const res = await call(app, 'GET', '/probe-db/unknown');
    assert.equal(res.status, 500);
    assert.equal(res.body.message, 'Internal server error');
  });

  it('sends security headers and hides the framework', async () => {
    const res = await fetch(`${app.url}/auth/config`);
    // helmet's legacy header; the CSP frame-ancestors 'none' below is what modern browsers apply.
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.ok(res.headers.get('strict-transport-security'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('list paging is bounded', () => {
  it('caps the page size and ignores junk values', async () => {
    const { clampPage, MAX_PAGE_SIZE } = await import('../src/common/http/pagination');
    assert.deepEqual(clampPage(undefined, undefined), { limit: 50, offset: 0 });
    assert.deepEqual(clampPage('100000', '20'), { limit: MAX_PAGE_SIZE, offset: 20 });
    assert.deepEqual(clampPage('abc', '-5'), { limit: 50, offset: 0 });
    assert.deepEqual(clampPage(10, 0), { limit: 10, offset: 0 });
  });
});
