import { afterEach, beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SupportController } from '../src/modules/support/support.controller';
import { SupportService } from '../src/modules/support/support.service';
import { expectedResolution } from '../src/common/constants/support';
import { FakeNotifications } from './support/notificationsFake';
import { call, startTestApp, type TestApp } from './support/app';

/**
 * Support tickets, part 1: SupportService against a small in-memory Prisma stand-in.
 * Part 2: the HTTP layer (global auth, validation pipe, rate limit) through the real controller.
 */

interface Ticket {
  id: string;
  ticketNumber: string;
  userId: string | null;
  requesterName: string;
  requesterEmail: string;
  requesterRole: string | null;
  registrationNumber: string | null;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  assignedTo: string | null;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

class FakeSupportPrisma {
  tickets: Ticket[] = [];
  runners = new Map<string, string>(); // userId -> registrationNumber
  /** Make the next create fail with a unique-number clash this many times. */
  clashes = 0;

  runnerRegistration = {
    findFirst: async ({ where }: { where: { userId: string } }) => {
      const reg = this.runners.get(where.userId);
      return reg ? { registrationNumber: reg } : null;
    },
    findUnique: async ({ where }: { where: { userId: string } }) => {
      const reg = this.runners.get(where.userId);
      return reg ? { registrationNumber: reg } : null;
    },
  };

  influencer = { findUnique: async () => ({ id: 'abcdef12-0000-4000-8000-000000000000' }) };

  supportTicket = {
    findFirst: async () => {
      const last = [...this.tickets].reverse().find((t) => t.ticketNumber.startsWith('TKT-'));
      return last ? { ticketNumber: last.ticketNumber } : null;
    },
    create: async ({ data }: { data: Partial<Ticket> & { ticketNumber: string } }) => {
      if (this.clashes > 0) {
        this.clashes -= 1;
        // someone else grabbed that number: store a ticket with it so the next number moves on
        this.tickets.push({ ...(this.blank()), ticketNumber: data.ticketNumber, userId: 'other' });
        throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
      }
      const t: Ticket = { ...this.blank(), ...data } as Ticket;
      this.tickets.push(t);
      return t;
    },
    findMany: async ({ where, take }: { where: { userId: string }; take: number }) =>
      this.tickets
        .filter((t) => t.userId === where.userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, take)
        .map(({ assignedTo: _a, requesterName: _n, requesterEmail: _e, requesterRole: _r, registrationNumber: _g, userId: _u, ...mine }) => mine),
  };

  private blank(): Ticket {
    return {
      id: randomUUID(), ticketNumber: '', userId: null, requesterName: '', requesterEmail: '', requesterRole: null, registrationNumber: null,
      category: 'OTHER', subject: '', message: '', priority: 'NORMAL', status: 'OPEN', assignedTo: null, resolutionNote: null,
      createdAt: new Date(Date.now() + this.tickets.length), updatedAt: new Date(),
    };
  }
}

const user = (over: Partial<User> = {}): User =>
  ({ id: 'user-1', firstName: 'Asha', lastName: 'Runner', email: 'Asha@Example.com', phone: '9876543210', role: 'RUNNER', status: 'ACTIVE', ...over }) as User;
const dto = { topic: 'BIB_EXPO', subject: 'Bib name is wrong', message: 'Please change the name printed on my bib.' };

describe('SupportService', () => {
  let prisma: FakeSupportPrisma;
  let service: SupportService;

  beforeEach(() => {
    prisma = new FakeSupportPrisma();
    service = new SupportService(prisma as unknown as PrismaService, new FakeNotifications().asService());
  });

  it('adds the INF- reference to the ticket of an influencer', async () => {
    await service.createMyTicket(user({ role: 'INFLUENCER' }), dto);
    assert.equal(prisma.tickets[0].registrationNumber, 'INF-ABCDEF12');
  });

  it('takes the sender details from the account, not from the request', async () => {
    prisma.runners.set('user-1', 'RJG-2027-10K-1234');
    const ticket = await service.createMyTicket(user(), dto);
    assert.equal(ticket.ticketNumber, 'TKT-000001');
    assert.equal(ticket.status, 'OPEN');
    const stored = prisma.tickets[0];
    assert.equal(stored.userId, 'user-1');
    assert.equal(stored.requesterName, 'Asha Runner');
    assert.equal(stored.requesterEmail, 'asha@example.com');
    assert.equal(stored.requesterRole, 'RUNNER');
    assert.equal(stored.registrationNumber, 'RJG-2027-10K-1234');
    assert.equal(stored.category, 'BIB_EXPO');
  });

  it('leaves the registration number empty for roles without a runner registration', async () => {
    await service.createMyTicket(user({ role: 'VOLUNTEER' }), dto);
    assert.equal(prisma.tickets[0].registrationNumber, null);
    assert.equal(prisma.tickets[0].requesterRole, 'VOLUNTEER');
  });

  it('numbers tickets one after another and promises a faster answer for urgent ones', async () => {
    const a = await service.createMyTicket(user(), dto);
    const b = await service.createMyTicket(user(), { ...dto, priority: 'URGENT' });
    assert.equal(a.ticketNumber, 'TKT-000001');
    assert.equal(b.ticketNumber, 'TKT-000002');
    assert.equal(a.priority, 'NORMAL');
    assert.equal(b.priority, 'URGENT');
    assert.equal(a.expectedResolution, expectedResolution('NORMAL'));
    assert.equal(b.expectedResolution, expectedResolution('URGENT'));
    assert.notEqual(a.expectedResolution, b.expectedResolution);
  });

  it('takes the next number when two tickets collide', async () => {
    prisma.clashes = 1;
    const ticket = await service.createMyTicket(user(), dto);
    assert.equal(ticket.ticketNumber, 'TKT-000002');
  });

  it('refuses an account without an email address', async () => {
    await assert.rejects(() => service.createMyTicket(user({ email: null }), dto), BadRequestException);
    assert.equal(prisma.tickets.length, 0);
  });

  it('lists only my tickets, newest first, without internal fields', async () => {
    await service.createMyTicket(user(), { ...dto, subject: 'First question' });
    await service.createMyTicket(user({ id: 'user-2', email: 'b@example.com' }), { ...dto, subject: 'Someone else' });
    await service.createMyTicket(user(), { ...dto, subject: 'Second question' });

    const mine = await service.listMine('user-1');
    assert.deepEqual(mine.map((t) => t.subject), ['Second question', 'First question']);
    for (const t of mine) {
      for (const hidden of ['assignedTo', 'requesterEmail', 'requesterName', 'userId', 'registrationNumber']) assert.ok(!(hidden in t), `${hidden} must not be returned`);
    }
    assert.deepEqual(await service.listMine('nobody'), []);
  });
});

describe('support HTTP layer', () => {
  const seen: Array<{ method: string; args: unknown[] }> = [];
  const recorder = {
    createMyTicket: async (...args: unknown[]) => (seen.push({ method: 'createMyTicket', args }), { ticketNumber: 'TKT-000001' }),
    listMine: async (...args: unknown[]) => (seen.push({ method: 'listMine', args }), []),
  };
  let app: TestApp;
  let token = '';
  let userId = '';

  // A fresh app per test: ticket creation is limited to 5 per minute, and every request counts (even rejected ones).
  beforeEach(async () => {
    seen.length = 0;
    app = await startTestApp({ controllers: [SupportController], providers: [{ provide: SupportService, useValue: recorder }] });
    const auth = app.supabase.addAuthUser('asha@example.com', 'correct-horse');
    const row = app.prisma.addUser({ email: 'asha@example.com', supabaseAuthId: auth.id, role: 'RUNNER', status: 'ACTIVE', phone: null });
    userId = row.id;
    const res = await call(app, 'POST', '/auth/login', { body: { identifier: 'asha@example.com', password: 'correct-horse' } });
    token = res.body.session.accessToken;
  });
  afterEach(async () => {
    await app.close();
  });

  const valid = { topic: 'BIB_EXPO', subject: 'Bib name is wrong', message: 'Please change the name printed on my bib.' };

  it('needs a session', async () => {
    assert.equal((await call(app, 'POST', '/support/tickets', { body: valid })).status, 401);
    assert.equal((await call(app, 'GET', '/support/tickets/me')).status, 401);
    assert.equal(seen.length, 0);
  });

  it('rejects a topic that is not a well-formed id', async () => {
    for (const topic of ['not a topic', 'lowercase_topic', 'A'.repeat(41), '']) {
      assert.equal((await call(app, 'POST', '/support/tickets', { token, body: { ...valid, topic } })).status, 400, JSON.stringify(topic));
    }
    assert.equal(seen.length, 0);
  });

  it('accepts the topic ids every dashboard offers, including the partner portals', async () => {
    // Five requests: the per-minute limit for creating tickets.
    for (const topic of ['BIB_EXPO', 'OTHER', 'ROSTER_UPLOAD', 'GST_BILLING', 'POWER_SETUP']) {
      assert.equal((await call(app, 'POST', '/support/tickets', { token, body: { ...valid, topic } })).status, 201, topic);
    }
    assert.equal(seen.length, 5);
  });

  it('rejects a too-short message or subject and a bad priority', async () => {
    for (const body of [{ ...valid, message: 'too short' }, { ...valid, subject: 'x' }, { ...valid, priority: 'LOW' }]) {
      assert.equal((await call(app, 'POST', '/support/tickets', { token, body })).status, 400, JSON.stringify(body));
    }
    assert.equal(seen.length, 0);
  });

  it('does not accept who the ticket is from: those fields are rejected', async () => {
    for (const extra of [{ requesterEmail: 'boss@example.com' }, { requesterName: 'Someone Else' }, { registrationNumber: 'RJG-2027-10K-9999' }, { userId: 'x' }]) {
      assert.equal((await call(app, 'POST', '/support/tickets', { token, body: { ...valid, ...extra } })).status, 400, JSON.stringify(extra));
    }
    assert.equal(seen.length, 0);
  });

  it('passes a valid ticket to the service with the signed-in user, trimmed', async () => {
    const res = await call(app, 'POST', '/support/tickets', { token, body: { ...valid, subject: '  Bib name is wrong  ', priority: 'URGENT' } });
    assert.equal(res.status, 201);
    assert.equal(seen[0].method, 'createMyTicket');
    const [dbUser, passed] = seen[0].args as [{ id: string }, { subject: string; priority: string; topic: string }];
    assert.equal(dbUser.id, userId);
    assert.equal(passed.subject, 'Bib name is wrong');
    assert.equal(passed.priority, 'URGENT');
    assert.equal(passed.topic, 'BIB_EXPO');
  });

  it('lists my tickets for the signed-in user', async () => {
    const res = await call(app, 'GET', '/support/tickets/me', { token });
    assert.equal(res.status, 200);
    assert.equal(seen[0].method, 'listMine');
    assert.equal(seen[0].args[0], userId);
  });

  it('rate limits ticket creation (5 per minute)', async () => {
    const results: number[] = [];
    for (let i = 0; i < 8; i++) results.push((await call(app, 'POST', '/support/tickets', { token, body: valid })).status);
    assert.ok(results.includes(429), `expected a 429 in ${results.join(',')}`);
  });
});
