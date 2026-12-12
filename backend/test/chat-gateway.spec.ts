import 'reflect-metadata';
import { after, afterEach, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type { AddressInfo } from 'net';
import { io as connect, type Socket } from 'socket.io-client';
import { PrismaService } from '../src/prisma/prisma.service';
import { ChatGateway } from '../src/modules/chat/chat.gateway';
import { ChatService } from '../src/modules/chat/chat.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { FakeNotifications } from './support/notificationsFake';
import { ChatTicketService } from '../src/modules/chat/chat-ticket.service';
import { dmKeyFor } from '../src/modules/chat/chat.rules';
import { FakeChatPrisma } from './support/chatFake';

/** Real Socket.IO server and clients over a real port; only the database is an in-memory stand-in. */
describe('chat WebSocket gateway', () => {
  const db = new FakeChatPrisma();
  let app: INestApplication;
  let url: string;
  let tickets: ChatTicketService;
  const sockets: Socket[] = [];

  const asha = db.addUser('Asha');
  const bala = db.addUser('Bala');
  const vol = db.addUser('Vik', 'VOLUNTEER');
  const gone = db.addUser('Zed', 'RUNNER', 'SUSPENDED');
  const cora = db.addUser('Cora'); // her own sender, so the burst test above cannot use up her message allowance
  const general = db.addChannel({ name: 'general' });
  const volunteers = db.addChannel({ name: 'volunteers', kind: 'ROLE', allowedRoles: ['VOLUNTEER'] });
  // A private chat between Asha and Bala (Vik is not in it).
  const dm = db.addChannel({ name: 'Direct message', kind: 'DIRECT', slug: null, dmKey: dmKeyFor(asha.id, bala.id) });
  const dm2 = db.addChannel({ name: 'Direct message', kind: 'DIRECT', slug: null, dmKey: dmKeyFor(cora.id, bala.id) });
  db.members.push({ channelId: dm2.id, userId: cora.id, lastReadAt: new Date(), clearedAt: null }, { channelId: dm2.id, userId: bala.id, lastReadAt: new Date(), clearedAt: null });
  db.members.push({ channelId: dm.id, userId: asha.id, lastReadAt: new Date(), clearedAt: null }, { channelId: dm.id, userId: bala.id, lastReadAt: new Date(), clearedAt: null });

  before(async () => {
    process.env.CHAT_TICKET_SECRET = 'gateway-test-secret-long-enough';
    @Module({
      providers: [
        { provide: PrismaService, useValue: db },
        { provide: NotificationsService, useValue: new FakeNotifications() },
        ChatService,
        ChatTicketService,
        ChatGateway,
      ],
    })
    class TestModule {}
    app = await NestFactory.create(TestModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/chat`;
    tickets = app.get(ChatTicketService);
  });

  after(async () => {
    for (const s of sockets) s.disconnect();
    await app.close();
  });

  // Each test starts with nobody connected, so "first connection" and the 5-per-person limit behave as in real use.
  afterEach(async () => {
    for (const s of sockets.splice(0)) s.disconnect();
    await new Promise((r) => setTimeout(r, 150));
  });

  /** Resolves 'ready' or the error code when the server turns the connection away. */
  function open(ticket: string): Promise<{ socket: Socket; outcome: string }> {
    return new Promise((resolve) => {
      const socket = connect(url, { auth: { ticket }, transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      socket.on('ready', () => resolve({ socket, outcome: 'ready' }));
      socket.on('chat:error', (e: { code: string }) => resolve({ socket, outcome: e.code }));
      socket.on('connect_error', () => resolve({ socket, outcome: 'connect_error' }));
    });
  }
  const ticketFor = (id: string) => tickets.issue(id).ticket;
  const nextEvent = <T>(socket: Socket, event: string) => new Promise<T>((r) => socket.once(event, r));
  const send = (socket: Socket, channelId: string, body: unknown) =>
    new Promise<any>((r) => socket.emit('message:send', { channelId, body }, r));

  it('refuses a missing, forged or expired ticket', async () => {
    assert.equal((await open('')).outcome, 'unauthorized');
    assert.equal((await open('a.b')).outcome, 'unauthorized');
    assert.equal((await open(tickets.issue(asha.id, Date.now() - 120_000).ticket)).outcome, 'unauthorized');
  });

  it('refuses a suspended account even with a valid ticket', async () => {
    assert.equal((await open(ticketFor(gone.id))).outcome, 'unauthorized');
  });

  it('delivers a message live to another member and saves it', async () => {
    const a = (await open(ticketFor(asha.id))).socket;
    const b = (await open(ticketFor(bala.id))).socket;
    const heard = nextEvent<any>(b, 'message:new');
    const ack = await send(a, general.id, '  hello Rajgir ');
    assert.equal(ack.ok, true);
    assert.equal(ack.message.body, 'hello Rajgir');
    const got = await heard;
    assert.equal(got.body, 'hello Rajgir');
    assert.equal(got.sender.name, 'Asha Test');
    assert.equal(db.messages.length >= 1, true);
  });

  it('does not deliver a role channel to someone outside the role, and refuses their send', async () => {
    const v = (await open(ticketFor(vol.id))).socket;
    const a = (await open(ticketFor(asha.id))).socket;
    let leaked = false;
    a.on('message:new', (m: any) => {
      if (m.channelId === volunteers.id) leaked = true;
    });
    const heard = nextEvent<any>(v, 'message:new');
    assert.equal((await send(v, volunteers.id, 'crew only')).ok, true);
    await heard;
    const denied = await send(a, volunteers.id, 'let me in');
    assert.equal(denied.ok, false);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(leaked, false);
  });

  it('returns readable errors for empty or oversized messages and throttles bursts', async () => {
    const a = (await open(ticketFor(asha.id))).socket;
    assert.equal((await send(a, general.id, '   ')).ok, false);
    assert.equal((await send(a, general.id, 'x'.repeat(1001))).ok, false);
    assert.equal((await send(a, 12345 as unknown as string, 'bad channel')).ok, false);
    let refused = 0;
    for (let i = 0; i < 25; i++) if (!(await send(a, general.id, `m${i}`)).ok) refused += 1;
    assert.equal(refused > 0, true);
  });

  it('passes "typing" to the other person in a direct chat only', async () => {
    const a = (await open(ticketFor(asha.id))).socket;
    const b = (await open(ticketFor(bala.id))).socket;
    const v = (await open(ticketFor(vol.id))).socket;
    let overheard = false;
    v.on('typing', () => (overheard = true));
    const heard = nextEvent<any>(b, 'typing');
    a.emit('typing', { channelId: dm.id, typing: true });
    const got = await heard;
    assert.deepEqual(got, { channelId: dm.id, userId: asha.id, typing: true });
    // Someone who is not in the chat cannot send typing signals into it either.
    let spoofed = false;
    a.on('typing', () => (spoofed = true));
    v.emit('typing', { channelId: dm.id, typing: true });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(overheard, false);
    assert.equal(spoofed, false);
  });

  it('tells people when someone they chat with comes online or goes offline, and answers who is online', async () => {
    const b = (await open(ticketFor(bala.id))).socket;
    const cameOnline = nextEvent<any>(b, 'presence:update');
    const a = (await open(ticketFor(asha.id))).socket;
    assert.deepEqual(await cameOnline, { userId: asha.id, online: true });

    const answer = await new Promise<{ online: string[] }>((r) => a.emit('presence:query', r));
    assert.deepEqual(answer.online, [bala.id]);
    // Vik has no chat with anyone, so learns nothing about who is online.
    const v = (await open(ticketFor(vol.id))).socket;
    assert.deepEqual((await new Promise<{ online: string[] }>((r) => v.emit('presence:query', r))).online, []);

    const wentOffline = nextEvent<any>(b, 'presence:update');
    a.disconnect();
    assert.deepEqual(await wentOffline, { userId: asha.id, online: false });
  });

  it('delivers a reply with the quoted message and refuses a quote from another chat', async () => {
    const a = (await open(ticketFor(cora.id))).socket;
    const b = (await open(ticketFor(bala.id))).socket;
    const first = await send(a, dm2.id, 'ready for race day?');
    // The first message's own broadcast may still be on its way: wait for the reply specifically.
    const heard = new Promise<any>((resolve) => b.on('message:new', (m: any) => m.body === 'yes!' && resolve(m)));
    const ack = await new Promise<any>((r) => a.emit('message:send', { channelId: dm2.id, body: 'yes!', replyToId: first.message.id }, r));
    assert.equal(ack.ok, true);
    assert.equal((await heard).replyTo.body, 'ready for race day?');
    const elsewhere = await new Promise<any>((r) => a.emit('message:send', { channelId: general.id, body: 'no', replyToId: first.message.id }, r));
    assert.equal(elsewhere.ok, false);
  });
});
