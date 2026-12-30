import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { ConflictException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { ChatService } from '../src/modules/chat/chat.service';
import { ChatTicketService } from '../src/modules/chat/chat-ticket.service';
import { FakeChatPrisma } from './support/chatFake';
import { FakeNotifications } from './support/notificationsFake';
import { SendLimiter, canPostInGroupChannel, canSeeGroupChannel, checkBody, dmKeyFor, type ChannelRules } from '../src/modules/chat/chat.rules';

const group = (over: Partial<ChannelRules> = {}): ChannelRules => ({ kind: 'PUBLIC', allowedRoles: [], staffOnlyPost: false, isArchived: false, ...over });
const person = (role: any, status: any = 'ACTIVE') => ({ id: randomUUID(), role, status });

describe('chat rules', () => {
  it('public channels are open to every active or pending-approval account, not suspended or role-less ones', () => {
    assert.equal(canSeeGroupChannel(person('RUNNER'), group()), true);
    assert.equal(canSeeGroupChannel(person('VENDOR', 'PENDING_APPROVAL'), group()), true);
    assert.equal(canSeeGroupChannel(person('RUNNER', 'SUSPENDED'), group()), false);
    assert.equal(canSeeGroupChannel(person(null, 'PENDING_ONBOARDING'), group()), false);
  });

  it('role channels admit only their roles plus staff; archived and direct are never group-visible', () => {
    const volunteers = group({ kind: 'ROLE', allowedRoles: ['VOLUNTEER'] });
    assert.equal(canSeeGroupChannel(person('VOLUNTEER'), volunteers), true);
    assert.equal(canSeeGroupChannel(person('RUNNER'), volunteers), false);
    assert.equal(canSeeGroupChannel(person('SUPER_ADMIN'), volunteers), true);
    assert.equal(canSeeGroupChannel(person('RUNNER'), group({ isArchived: true })), false);
    assert.equal(canSeeGroupChannel(person('RUNNER'), group({ kind: 'DIRECT' })), false);
  });

  it('staff-only channels can be read by all but posted to only by staff', () => {
    const news = group({ staffOnlyPost: true });
    assert.equal(canSeeGroupChannel(person('RUNNER'), news), true);
    assert.equal(canPostInGroupChannel(person('RUNNER'), news), false);
    assert.equal(canPostInGroupChannel(person('SUPER_ADMIN'), news), true);
  });

  it('dmKeyFor is the same whichever person starts the chat', () => {
    assert.equal(dmKeyFor('b', 'a'), dmKeyFor('a', 'b'));
  });

  it('checkBody trims, strips control characters and enforces 1..1000', () => {
    assert.deepEqual(checkBody('  hello \u0000there  '), { ok: true, body: 'hello there' });
    assert.equal(checkBody('   ').ok, false);
    assert.equal(checkBody(42).ok, false);
    assert.equal(checkBody('a'.repeat(1001)).ok, false);
    assert.equal(checkBody('a'.repeat(1000)).ok, true);
    assert.deepEqual(checkBody('<b>hi</b>'), { ok: true, body: '<b>hi</b>' }); // stored as text; React escapes on render
  });

  it('SendLimiter allows a burst then blocks, then recovers after the window', () => {
    let now = 0;
    const limiter = new SendLimiter(3, 1000, () => now);
    assert.deepEqual([1, 2, 3, 4].map(() => limiter.allow('u')), [true, true, true, false]);
    assert.equal(limiter.allow('other'), true);
    now = 1500;
    assert.equal(limiter.allow('u'), true);
  });
});

describe('chat tickets', () => {
  const make = () => {
    process.env.CHAT_TICKET_SECRET = 'a-test-secret-that-is-long-enough';
    return new ChatTicketService();
  };

  it('verifies a fresh ticket and returns the user id', () => {
    const t = make();
    const { ticket } = t.issue('user-1', 1000);
    assert.equal(t.verify(ticket, 2000), 'user-1');
  });

  it('rejects expired, tampered, malformed and foreign-secret tickets', () => {
    const t = make();
    const { ticket } = t.issue('user-1', 1000);
    assert.equal(t.verify(ticket, 1000 + 61_000), null);
    const [payload, sig] = ticket.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ uid: 'admin', exp: 9e15 })).toString('base64url');
    assert.equal(t.verify(`${forgedPayload}.${sig}`, 2000), null);
    assert.equal(t.verify(`${payload}.x${sig}`, 2000), null);
    assert.equal(t.verify('garbage', 2000), null);
    assert.equal(t.verify(undefined, 2000), null);
    process.env.CHAT_TICKET_SECRET = 'another-secret-also-long-enough-1';
    assert.equal(new ChatTicketService().verify(ticket, 2000), null);
    process.env.CHAT_TICKET_SECRET = 'a-test-secret-that-is-long-enough';
  });
});

const setup = () => {
  const db = new FakeChatPrisma();
  const notifications = new FakeNotifications();
  return { db, notifications, chat: new ChatService(db as unknown as PrismaService, notifications.asService()) };
};

describe('ChatService', () => {
  it('lists only channels the role may read, and splits out direct chats', async () => {
    const { db, chat } = setup();
    const runner = db.addUser('Asha');
    db.addChannel({ name: 'general' });
    db.addChannel({ name: 'volunteers', kind: 'ROLE', allowedRoles: ['VOLUNTEER'] });
    const { channels, directs } = await chat.listChannels(runner.id);
    assert.deepEqual(channels.map((c) => c.name), ['general']);
    assert.equal(directs.length, 0);
  });

  it('sends a message, hides role channels from outsiders as NotFound, and blocks suspended senders', async () => {
    const { db, chat } = setup();
    const runner = db.addUser('Asha');
    const suspended = db.addUser('Zed', 'RUNNER', 'SUSPENDED');
    const general = db.addChannel({ name: 'general' });
    const vols = db.addChannel({ name: 'volunteers', kind: 'ROLE', allowedRoles: ['VOLUNTEER'] });

    const sent = await chat.send(runner.id, general.id, '  Hello Rajgir  ');
    assert.equal(sent.body, 'Hello Rajgir');
    assert.equal(sent.sender?.name, 'Asha Test');

    await assert.rejects(chat.send(runner.id, vols.id, 'hi'), NotFoundException);
    await assert.rejects(chat.messages(runner.id, vols.id), NotFoundException);
    await assert.rejects(chat.send(suspended.id, general.id, 'hi'), ForbiddenException);
    await assert.rejects(chat.send(runner.id, general.id, '   '), BadRequestException);
  });

  it('only staff can post in a staff-only channel', async () => {
    const { db, chat } = setup();
    const runner = db.addUser('Asha');
    const staff = db.addUser('Org', 'SUPER_ADMIN');
    const news = db.addChannel({ name: 'announcements', staffOnlyPost: true });
    await assert.rejects(chat.send(runner.id, news.id, 'hi'), ForbiddenException);
    assert.equal((await chat.send(staff.id, news.id, 'Expo opens at 10')).sender?.staff, true);
  });

  it('opens one direct chat per pair, keeps it private, and respects blocks', async () => {
    const { db, chat } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala');
    const c = db.addUser('Chitra');

    const first = await chat.openDirect(a.id, b.id);
    const again = await chat.openDirect(b.id, a.id);
    assert.equal(first.created, true);
    assert.equal(again.created, false);
    assert.equal(again.channelId, first.channelId);

    await chat.send(a.id, first.channelId, 'hi Bala');
    assert.equal((await chat.messages(b.id, first.channelId)).messages.length, 1);
    await assert.rejects(chat.messages(c.id, first.channelId), NotFoundException);
    await assert.rejects(chat.send(c.id, first.channelId, 'intruder'), NotFoundException);

    await chat.block(b.id, a.id);
    await assert.rejects(chat.send(a.id, first.channelId, 'again'), ForbiddenException);
    await assert.rejects(chat.openDirect(a.id, b.id), ForbiddenException);
    await chat.unblock(b.id, a.id);
    await chat.send(a.id, first.channelId, 'sorry');

    await assert.rejects(chat.openDirect(a.id, a.id), BadRequestException);
    // Waiting-for-approval accounts (volunteers, sponsors, ...) can be messaged; suspended or unfinished ones cannot.
    const waiting = db.addUser('Dev', 'VOLUNTEER', 'PENDING_APPROVAL');
    await chat.openDirect(a.id, waiting.id);
    const suspended = db.addUser('Sus', 'RUNNER', 'SUSPENDED');
    await assert.rejects(chat.openDirect(a.id, suspended.id), NotFoundException);
  });

  it('pages history with a cursor and reports unread counts', async () => {
    const { db, chat } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala');
    const general = db.addChannel({ name: 'general' });
    await chat.markRead(a.id, general.id);
    await new Promise((r) => setTimeout(r, 5));
    for (let i = 0; i < 3; i++) {
      await chat.send(b.id, general.id, `m${i}`);
      await new Promise((r) => setTimeout(r, 2));
    }
    assert.equal((await chat.listChannels(a.id)).channels[0].unread, 3);
    await chat.markRead(a.id, general.id);
    assert.equal((await chat.listChannels(a.id)).channels[0].unread, 0);

    const page = await chat.messages(a.id, general.id, undefined, 2);
    assert.deepEqual(page.messages.map((m) => m.body), ['m1', 'm2']);
    assert.equal(page.hasMore, true);
    const older = await chat.messages(a.id, general.id, page.messages[0].id, 2);
    assert.deepEqual(older.messages.map((m) => m.body), ['m0']);
    assert.equal(older.hasMore, false);
  });

  it('lets authors and staff remove messages, hides the text, and refuses others', async () => {
    const { db, chat } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala');
    const staff = db.addUser('Org', 'SUPER_ADMIN');
    const general = db.addChannel({ name: 'general' });
    const m = await chat.send(a.id, general.id, 'oops');
    await assert.rejects(chat.remove(b.id, m.id), ForbiddenException);
    await chat.remove(staff.id, m.id);
    const view = (await chat.messages(a.id, general.id)).messages[0];
    assert.equal(view.deleted, true);
    assert.equal(view.body, null);
  });
});

describe('ChatService: replies, clearing, reports, unread, receipts', () => {
  async function dm() {
    const { db, chat } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala', 'VOLUNTEER', 'PENDING_APPROVAL');
    const { channelId } = await chat.openDirect(a.id, b.id);
    await new Promise((r) => setTimeout(r, 3)); // the fake has millisecond timestamps; the real database does not need this
    return { db, chat, a, b, channelId };
  }

  it('quotes a message from the same chat and shows its text, but never one from another chat', async () => {
    const { db, chat, a, b, channelId } = await dm();
    const first = await chat.send(a.id, channelId, 'where is the expo?');
    const reply = await chat.send(b.id, channelId, 'at the stadium', first.id);
    assert.equal(reply.replyTo?.id, first.id);
    assert.equal(reply.replyTo?.body, 'where is the expo?');
    assert.equal(reply.replyTo?.sender?.name, 'Asha Test');

    const c = db.addUser('Chitra');
    const other = (await chat.openDirect(a.id, c.id)).channelId;
    await assert.rejects(chat.send(a.id, other, 'sneaky', first.id), BadRequestException);
    await assert.rejects(chat.send(a.id, channelId, 'bad id', 'not-a-uuid'), BadRequestException);

    await chat.remove(a.id, first.id);
    const page = await chat.messages(b.id, channelId);
    const quoted = page.messages.find((m) => m.id === reply.id)?.replyTo;
    assert.equal(quoted?.deleted, true);
    assert.equal(quoted?.body, null);
  });

  it('clear chat hides older messages for that person only and resets their unread', async () => {
    const { chat, a, b, channelId } = await dm();
    await chat.send(a.id, channelId, 'one');
    await new Promise((r) => setTimeout(r, 3));
    await chat.send(a.id, channelId, 'two');
    await new Promise((r) => setTimeout(r, 5));
    await chat.clearChat(b.id, channelId);
    assert.equal((await chat.messages(b.id, channelId)).messages.length, 0);
    assert.equal((await chat.messages(a.id, channelId)).messages.length, 2);
    await new Promise((r) => setTimeout(r, 5));
    await chat.send(a.id, channelId, 'three');
    assert.deepEqual((await chat.messages(b.id, channelId)).messages.map((m) => m.body), ['three']);
    assert.equal((await chat.unreadTotal(b.id)).unread, 1);
  });

  it('only direct chats can be cleared or reported', async () => {
    const { db, chat, a } = await dm();
    const general = db.addChannel({ name: 'general' });
    await assert.rejects(chat.clearChat(a.id, general.id), BadRequestException);
    await assert.rejects(chat.report(a.id, general.id, 'Spam or scam'), BadRequestException);
  });

  it('a report saves the latest messages as evidence, once per person while it is open', async () => {
    const { db, chat, a, b, channelId } = await dm();
    await chat.send(b.id, channelId, 'rude message');
    await new Promise((r) => setTimeout(r, 3));
    await chat.send(a.id, channelId, 'please stop');
    const { id } = await chat.report(a.id, channelId, 'Harassment or abuse', '  details here ');
    const saved = db.reports.find((r) => r.id === id);
    assert.equal(saved.reportedUserId, b.id);
    assert.equal(saved.reporterId, a.id);
    assert.equal(saved.description, 'details here');
    assert.deepEqual(saved.evidence.map((e: any) => e.body), ['rude message', 'please stop']);
    await assert.rejects(chat.report(a.id, channelId, 'Other'), ConflictException);
    // The reported person can still report back; a stranger cannot report this chat at all.
    await chat.report(b.id, channelId, 'Other');
    const stranger = db.addUser('Sita');
    await assert.rejects(chat.report(stranger.id, channelId, 'Other'), NotFoundException);
  });

  it('counts unread across chats in one total and shows when the other person last read', async () => {
    const { chat, a, b, channelId } = await dm();
    await chat.send(a.id, channelId, 'hello');
    await chat.send(a.id, channelId, 'are you there');
    assert.equal((await chat.unreadTotal(b.id)).unread, 2);
    assert.equal((await chat.unreadTotal(a.id)).unread, 0);

    const before = (await chat.listChannels(a.id)).directs[0].peerReadAt;
    await new Promise((r) => setTimeout(r, 5));
    const read = await chat.markRead(b.id, channelId);
    assert.equal(read.direct, true);
    assert.equal((await chat.unreadTotal(b.id)).unread, 0);
    const after = (await chat.listChannels(a.id)).directs[0].peerReadAt;
    assert.equal(new Date(after as string).getTime() > new Date(before as string).getTime(), true);
  });

  it('lists the people someone chats with, except anyone blocked either way', async () => {
    const { db, chat, a, b } = await dm();
    const c = db.addUser('Chitra');
    await chat.openDirect(a.id, c.id);
    assert.deepEqual((await chat.directPeerIds(a.id)).sort(), [b.id, c.id].sort());
    await chat.block(c.id, a.id);
    assert.deepEqual(await chat.directPeerIds(a.id), [b.id]);
  });

  it('lists chats newest first with a last-message preview, and lists who I blocked', async () => {
    const { db, chat, a, b } = await dm();
    const c = db.addUser('Chitra');
    const ab = (await chat.openDirect(a.id, b.id)).channelId;
    const ac = (await chat.openDirect(a.id, c.id)).channelId;
    await chat.send(a.id, ab, 'older');
    await new Promise((r) => setTimeout(r, 5));
    await chat.send(c.id, ac, 'newer from Chitra');

    const { directs } = await chat.listChannels(a.id);
    assert.deepEqual(directs.map((d) => d.id), [ac, ab]);
    assert.equal(directs[0].lastMessage?.body, 'newer from Chitra');
    assert.equal(directs[0].lastMessage?.mine, false);
    assert.equal(directs[1].lastMessage?.mine, true);

    await chat.clearChat(a.id, ab);
    assert.equal((await chat.listChannels(a.id)).directs.find((d) => d.id === ab)?.lastMessage, null);

    await chat.block(a.id, c.id);
    assert.deepEqual((await chat.blockedPeople(a.id)).map((p) => p.id), [c.id]);
    await chat.unblock(a.id, c.id);
    assert.deepEqual(await chat.blockedPeople(a.id), []);
  });
});

describe('ChatService: bell notifications for new messages', () => {
  const join = (db: FakeChatPrisma, channelId: string, ...ids: string[]) =>
    ids.forEach((userId) => db.members.push({ channelId, userId, lastReadAt: new Date(0), clearedAt: null }));

  it('direct messages notify the other person without the message text', async () => {
    const { db, chat, notifications } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala');
    const dm = await chat.openDirect(a.id, b.id);
    await chat.send(a.id, dm.channelId, 'my private phone number is 98...');
    assert.equal(notifications.bulk.length, 1);
    assert.deepEqual(notifications.bulk[0].userIds, [b.id]);
    assert.doesNotMatch(notifications.bulk[0].message, /phone/);
    assert.equal(notifications.users.length, 0);
  });

  it('community messages skip people in a block with the sender and accounts that cannot use chat', async () => {
    const { db, chat, notifications } = setup();
    const [sender, friend, blocker, suspended] = [db.addUser('Asha'), db.addUser('Bala'), db.addUser('Chitra'), db.addUser('Dev', 'RUNNER', 'SUSPENDED')];
    const club = db.addChannel({ name: 'community-club', kind: 'COMMUNITY' });
    join(db, club.id, sender.id, friend.id, blocker.id, suspended.id);
    await chat.block(blocker.id, sender.id);
    await chat.send(sender.id, club.id, 'long run on Sunday');
    assert.deepEqual(notifications.bulk.map((n) => n.userIds), [[friend.id]]);
  });

  it('organiser channels never ping the bell', async () => {
    const { db, chat, notifications } = setup();
    const a = db.addUser('Asha');
    const b = db.addUser('Bala');
    const general = db.addChannel({ name: 'general' });
    join(db, general.id, a.id, b.id);
    await chat.send(a.id, general.id, 'hello all');
    assert.equal(notifications.bulk.length + notifications.users.length, 0);
  });
});
