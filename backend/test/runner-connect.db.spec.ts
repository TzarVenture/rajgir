import { after, before, beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { ChatService } from '../src/modules/chat/chat.service';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { StatusCleanupService } from '../src/modules/statuses/status-cleanup.service';
import { statusFileKeys } from '../src/modules/statuses/status-files';
import { StatusReportsService } from '../src/modules/statuses/status-reports.service';
import { StatusesService } from '../src/modules/statuses/statuses.service';
import { StorageService, type ObjectStore } from '../src/modules/storage/storage.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Connection requests and 24-hour statuses against a real PostgreSQL database with all migrations applied: who can find,
 * connect with and see whom, and what happens to statuses and their files when they end or are reported.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database. NEVER a shared or production one.
 */
const url = process.env.TEST_DATABASE_URL;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const MP4 = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom'), Buffer.alloc(32)]);

async function status(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    return err.getStatus();
  }
  assert.fail('expected the call to fail');
}

describe('runner connect and status (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let db: PrismaService;
  let notes: FakeNotifications;
  let chat: ChatService;
  let people: ConnectionsService;
  let statuses: StatusesService;
  let reports: StatusReportsService;
  let cleanup: StatusCleanupService;
  /** "bucket/key" of every stored file. */
  const files = new Set<string>();
  const userIds: string[] = [];
  const actor = { id: '', email: 'admin@example.com', role: 'SUPER_ADMIN' };

  type P = { id: string; name: string };
  let asha: P;
  let ravi: P;
  let sunil: P;

  async function newUser(name: string, role: 'RUNNER' | 'VENDOR' | 'SUPER_ADMIN' = 'RUNNER', state: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE'): Promise<P> {
    const u = await prisma.user.create({ data: { firstName: name, lastName: 'Kumar', email: `${name}-${Math.random().toString(36).slice(2)}@example.com`.toLowerCase(), role, status: state } });
    userIds.push(u.id);
    return { id: u.id, name };
  }

  /** a asks, b accepts. */
  async function connect(a: P, b: P) {
    await people.connect(a, b.id);
    await people.accept(b, a.id);
  }
  const seenBy = async (viewer: P, author: P) => (await statuses.list(viewer.id)).people.find((g) => g.person.id === author.id)?.statuses.map((s) => s.id) ?? [];

  before(async () => {
    process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test';
    process.env.R2_PUBLIC_BUCKET = 'test-public';
    process.env.R2_PRIVATE_BUCKET = 'test-private';
    prisma = new PrismaClient({ datasources: { db: { url } } });
    db = prisma as unknown as PrismaService;
    const store: ObjectStore = {
      put: async (bucket, key) => void files.add(`${bucket}/${key}`),
      remove: async (bucket, key) => void files.delete(`${bucket}/${key}`),
      sign: async (bucket, key, seconds) => `https://signed.example.test/${bucket}/${key}?s=${seconds}`,
    };
    const storage = new StorageService();
    storage.useStore(store);
    notes = new FakeNotifications();
    chat = new ChatService(db, notes.asService());
    people = new ConnectionsService(db, chat, notes.asService());
    statuses = new StatusesService(db, storage, notes.asService());
    reports = new StatusReportsService(db, storage, notes.asService());
    cleanup = new StatusCleanupService(db, storage);
    actor.id = (await newUser('Meera', 'SUPER_ADMIN')).id;
  });

  beforeEach(async () => {
    [asha, ravi, sunil] = [await newUser('Asha'), await newUser('Ravi'), await newUser('Sunil')];
    notes.users.length = 0;
    notes.admins.length = 0;
  });

  after(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  // ------------------------------------------------------------------ connect

  it('goes from request to connected, for both of them', async () => {
    assert.deepEqual(await people.connect(asha, ravi.id), { connection: 'REQUESTED' });
    assert.deepEqual(await people.connect(asha, ravi.id), { connection: 'REQUESTED' }, 'asking twice changes nothing');
    assert.equal(notes.users.filter((n) => n.userId === ravi.id).length, 1);
    assert.deepEqual((await people.list(ravi.id, 'requests')).people.map((p) => [p.id, p.connection]), [[asha.id, 'INCOMING']]);
    assert.deepEqual((await people.list(asha.id, 'sent')).people.map((p) => p.id), [ravi.id]);

    assert.deepEqual(await people.accept(ravi, asha.id), { connection: 'CONNECTED' });
    assert.deepEqual(await people.accept(ravi, asha.id), { connection: 'CONNECTED' }, 'accepting twice is fine');
    assert.equal(notes.users.filter((n) => n.userId === asha.id).length, 1);
    assert.deepEqual(await people.summary(ravi.id), { connections: 1, requests: 0, sent: 0 });
    assert.deepEqual(await people.summary(asha.id), { connections: 1, requests: 0, sent: 0 });
    assert.deepEqual((await people.list(asha.id, 'connections')).people.map((p) => p.id), [ravi.id]);
    assert.deepEqual((await people.list(ravi.id, 'connections')).people.map((p) => p.id), [asha.id]);
  });

  it('accepts their request when you ask someone who already asked you', async () => {
    await people.connect(asha, ravi.id);
    assert.deepEqual(await people.connect(ravi, asha.id), { connection: 'CONNECTED' });
    assert.equal(await prisma.runnerFollow.count({ where: { OR: [{ followerId: asha.id }, { followerId: ravi.id }] } }), 1);
  });

  it('disconnects both, whoever ends it', async () => {
    await connect(asha, ravi);
    await statuses.create(asha.id, { body: 'from asha' });
    await statuses.create(ravi.id, { body: 'from ravi' });
    assert.deepEqual(await people.disconnect(ravi.id, asha.id), { connection: 'NONE' });
    assert.deepEqual(await seenBy(asha, ravi), []);
    assert.deepEqual(await seenBy(ravi, asha), []);
  });

  it('only accepts a request that is still waiting, and only by the person asked', async () => {
    await people.connect(asha, ravi.id);
    assert.equal(await status(people.accept(sunil, asha.id)), 404);
    assert.equal(await status(people.accept(asha, ravi.id)), 404, 'you cannot accept your own request');
    await people.disconnect(asha.id, ravi.id);
    assert.equal(await status(people.accept(ravi, asha.id)), 404);
    await people.connect(asha, ravi.id);
    assert.deepEqual(await people.decline(ravi.id, asha.id), { connection: 'NONE' });
    assert.equal(notes.users.filter((n) => n.userId === asha.id).length, 0, 'declining is silent');
  });

  it('does not notify again for a request that is cancelled and sent again', async () => {
    const real = { ...notes, notifyUser: async (n: any) => prisma.notification.create({ data: { userId: n.userId, title: n.title, message: n.message, href: n.href } }) };
    const service = new ConnectionsService(db, chat, real as never);
    for (let i = 0; i < 3; i++) {
      await service.connect(asha, ravi.id);
      await service.disconnect(asha.id, ravi.id);
    }
    assert.equal(await prisma.notification.count({ where: { userId: ravi.id } }), 1);
  });

  it('finds active runners by name only, and shows no contact details', async () => {
    const vendor = await newUser('Ravina', 'VENDOR');
    const gone = await newUser('Ravindra', 'RUNNER', 'SUSPENDED');
    const tag = `Zed${Math.random().toString(36).slice(2, 8)}`;
    await prisma.user.updateMany({ where: { id: { in: [ravi.id, vendor.id, gone.id, asha.id] } }, data: { lastName: tag } });
    const found = (await people.search(asha.id, `rav ${tag.toLowerCase()}`)).people;
    assert.deepEqual(found.map((p) => p.id), [ravi.id], 'not the viewer, a vendor or a suspended runner');
    assert.ok(!JSON.stringify(found).includes('@'));
    assert.deepEqual((await people.search(asha.id, 'r')).people, []);
    assert.equal(await status(people.connect(asha, vendor.id)), 404);
    assert.equal(await status(people.connect(asha, gone.id)), 404);
    assert.equal(await status(people.connect(asha, asha.id)), 400);
  });

  it('suggests runners from my communities until I ask to connect', async () => {
    const club = await prisma.community.create({
      data: { ownerId: sunil.id, name: 'Hill Runners', description: 'x', city: 'Rajgir', clubName: 'Hill', members: { create: [asha, ravi].map((p) => ({ userId: p.id })) } },
    });
    const [card] = (await people.suggestions(asha.id)).people;
    assert.equal(card.id, ravi.id);
    assert.deepEqual(card.sharedCommunities, ['Hill Runners']);
    await people.connect(asha, ravi.id);
    assert.deepEqual((await people.suggestions(asha.id)).people, []);
    await prisma.community.update({ where: { id: club.id }, data: { deletedAt: new Date() } });
    assert.deepEqual((await people.suggestions(ravi.id)).people, [], 'not from a deleted community');
  });

  it('pages through connections from both sides without gaps or repeats, even at the same moment', async () => {
    const fans = await Promise.all(Array.from({ length: 25 }, (_, i) => newUser(`Fan${i}`)));
    const at = new Date();
    await prisma.runnerFollow.createMany({
      data: fans.map((f, i) => ({ ...(i % 2 ? { followerId: f.id, followingId: asha.id } : { followerId: asha.id, followingId: f.id }), status: 'ACCEPTED' as const, createdAt: at })),
    });
    const one = await people.list(asha.id, 'connections');
    const two = await people.list(asha.id, 'connections', one.nextCursor!);
    assert.equal(one.people.length, 20);
    assert.equal(two.nextCursor, null);
    assert.equal(new Set([...one.people, ...two.people].map((p) => p.id)).size, 25);
    assert.equal(await status(people.list(asha.id, 'connections', 'nonsense')), 400);
  });

  it('ends everything both ways when either blocks, from chat too; unblocking does not bring it back', async () => {
    await connect(asha, ravi);
    const { id } = await statuses.create(asha.id, { body: 'hello' });
    await chat.block(asha.id, ravi.id);
    assert.equal(await prisma.runnerFollow.count({ where: { OR: [{ followerId: ravi.id }, { followingId: ravi.id }] } }), 0);
    assert.deepEqual(await seenBy(ravi, asha), []);
    assert.equal(await status(statuses.markSeen(ravi.id, id)), 404);
    assert.equal(await status(people.connect(ravi, asha.id)), 404, 'the blocked person');
    assert.equal(await status(people.connect(asha, ravi.id)), 404, 'the one who blocked');
    assert.ok(!(await people.search(ravi.id, 'Asha Kumar')).people.some((p) => p.id === asha.id));
    assert.deepEqual((await people.blocked(asha.id)).people.map((p) => p.id), [ravi.id]);
    await people.unblock(asha.id, ravi.id);
    assert.deepEqual(await people.summary(asha.id), { connections: 0, requests: 0, sent: 0 });
    assert.equal((await people.connect(ravi, asha.id)).connection, 'REQUESTED');
  });

  it('hides statuses in a block even if a connection row were left behind', async () => {
    await connect(ravi, asha);
    await statuses.create(asha.id, { body: 'hello' });
    await prisma.chatBlock.create({ data: { blockerId: ravi.id, blockedId: asha.id } });
    assert.deepEqual(await seenBy(ravi, asha), []);
  });

  // ------------------------------------------------------------------ status

  it('shows a status to connections only, and stops at once when that ends', async () => {
    const { id } = await statuses.create(asha.id, { body: '  Long run done  ', background: 'gold' });
    await people.connect(ravi, asha.id);
    for (const viewer of [ravi, sunil]) {
      assert.deepEqual(await seenBy(viewer, asha), []);
      assert.equal(await status(statuses.markSeen(viewer.id, id)), 404);
      assert.equal(await status(statuses.report(viewer.id, id, { reason: 'spam' })), 404);
    }
    await people.accept(asha, ravi.id);
    assert.deepEqual(await seenBy(ravi, asha), [id]);
    const mine = await statuses.create(ravi.id, { body: 'mine' });
    assert.deepEqual(await seenBy(asha, ravi), [mine.id], 'both ways');

    await people.disconnect(asha.id, ravi.id);
    assert.deepEqual(await seenBy(ravi, asha), []);
    await connect(ravi, asha);
    await prisma.user.update({ where: { id: asha.id }, data: { status: 'SUSPENDED' } });
    assert.deepEqual(await seenBy(ravi, asha), [], 'a suspended author is hidden');
  });

  it('keeps files private and hands out links that end with the status', async () => {
    const photo = await statuses.create(asha.id, { body: 'sunrise', background: 'gold', width: 800, height: 600 }, { buffer: PNG });
    const clip = await statuses.create(asha.id, {}, { buffer: MP4 });
    assert.equal(photo.kind, 'IMAGE');
    assert.equal(photo.background, null);
    assert.equal(clip.kind, 'VIDEO');
    assert.match(photo.mediaUrl!, /^https:\/\/signed\.example\.test\/test-private\/content\/status\/.+\?s=3600$/);
    await prisma.runnerStatus.update({ where: { id: photo.id }, data: { expiresAt: new Date(Date.now() + 120_000) } });
    const url2 = (await statuses.list(asha.id)).mine.find((s) => s.id === photo.id)!.mediaUrl!;
    assert.ok(Number(url2.split('?s=')[1]) <= 120);

    assert.equal(await status(statuses.create(asha.id, { body: '   ' })), 400);
    assert.equal(await status(statuses.create(asha.id, {}, { buffer: Buffer.from('%PDF-1.7 no') })), 400);
    assert.equal(await status(statuses.create(asha.id, { body: 'x' }, { buffer: Buffer.alloc(0) })), 400);
  });

  it('tracks who has seen it; only the author reads that', async () => {
    await connect(ravi, asha);
    await connect(sunil, asha);
    const { id } = await statuses.create(asha.id, { body: 'hi' });
    assert.equal((await statuses.list(ravi.id)).people[0].hasUnseen, true);
    await statuses.markSeen(ravi.id, id);
    await statuses.markSeen(ravi.id, id);
    await statuses.markSeen(asha.id, id);
    assert.equal((await statuses.list(ravi.id)).people[0].hasUnseen, false);
    assert.equal((await statuses.list(ravi.id)).people[0].statuses[0].viewCount, null);
    const seen = await statuses.viewers(asha.id, id);
    assert.equal(seen.total, 1);
    assert.deepEqual(seen.viewers.map((v) => v.id), [ravi.id]);
    assert.equal(await status(statuses.viewers(ravi.id, id)), 404);
  });

  it('lets only the author edit and delete; editing does not buy more time', async () => {
    await connect(ravi, asha);
    const shot = await statuses.create(asha.id, { body: 'first' }, { buffer: PNG });
    const stored = files.size;
    assert.equal(await status(statuses.update(ravi.id, shot.id, { body: 'hacked' })), 404);
    assert.equal(await status(statuses.remove(ravi.id, shot.id)), 404);
    const edited = await statuses.update(asha.id, shot.id, { body: 'second' });
    assert.equal(edited.body, 'second');
    assert.ok(edited.editedAt);
    assert.equal(edited.expiresAt, shot.expiresAt);
    assert.equal((await statuses.update(asha.id, shot.id, { body: '' })).body, '', 'a caption may be removed');
    const text = await statuses.create(asha.id, { body: 'text' });
    assert.equal(await status(statuses.update(asha.id, text.id, { body: ' ' })), 400);
    assert.equal((await statuses.update(asha.id, text.id, { body: 'text', background: 'blue' })).background, 'blue');

    await statuses.remove(asha.id, shot.id);
    assert.equal(files.size, stored - 1);
    assert.deepEqual(await seenBy(ravi, asha), [text.id]);
  });

  it('allows 20 at a time', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    await prisma.runnerStatus.createMany({ data: Array.from({ length: 20 }, () => ({ authorId: asha.id, kind: 'TEXT' as const, body: 'x', expiresAt })) });
    assert.equal(await status(statuses.create(asha.id, { body: 'one more' })), 400);
    await prisma.runnerStatus.updateMany({ where: { authorId: asha.id }, data: { expiresAt: new Date(0) } });
    await statuses.create(asha.id, { body: 'fine again' });
  });

  it('hides an expired status at once and deletes the row and file later', async () => {
    await connect(ravi, asha);
    const old = await statuses.create(asha.id, {}, { buffer: PNG });
    const live = await statuses.create(asha.id, {}, { buffer: PNG });
    const [key] = await statusFileKeys(db, asha.id);
    await prisma.runnerStatus.update({ where: { id: old.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.deepEqual(await seenBy(ravi, asha), [live.id]);
    assert.equal(await status(statuses.update(asha.id, old.id, { body: 'x' })), 404);
    assert.equal(files.has(`test-private/${key}`), true);
    assert.ok((await cleanup.tick()) >= 1);
    assert.equal(await prisma.runnerStatus.count({ where: { id: old.id } }), 0);
    assert.equal(files.has(`test-private/${key}`), false);
    assert.equal(await prisma.runnerStatus.count({ where: { id: live.id } }), 1);
  });

  it('keeps a reported status as evidence until staff decide, whatever its author does', async () => {
    await connect(ravi, asha);
    await connect(sunil, asha);
    const shot = await statuses.create(asha.id, { body: 'bad' }, { buffer: PNG });
    const [key] = await statusFileKeys(db, asha.id);
    assert.equal(await status(statuses.report(asha.id, shot.id, { reason: 'spam' })), 400);
    await statuses.report(ravi.id, shot.id, { reason: 'harassment', details: 'look' });
    await statuses.report(ravi.id, shot.id, { reason: 'spam' });
    await statuses.report(sunil.id, shot.id, { reason: 'spam' });
    assert.equal(notes.admins.length, 1, 'staff hear once');
    assert.deepEqual(await seenBy(ravi, asha), [], 'hidden from the reporter');

    await statuses.remove(asha.id, shot.id);
    assert.deepEqual((await statuses.list(asha.id)).mine, []);
    await prisma.runnerStatus.update({ where: { id: shot.id }, data: { expiresAt: new Date(0) } });
    await cleanup.tick();
    assert.equal(files.has(`test-private/${key}`), true);

    const listed = (await reports.list('PENDING')).reports.filter((r) => r.post.id === shot.id);
    assert.equal(listed.length, 2);
    assert.equal(listed[0].post.reportCount, 2);
    assert.match(listed[0].post.mediaUrl!, /signed/);
    await reports.resolve(actor, listed[0].id, 'REMOVE');
    assert.equal(await prisma.runnerStatusReport.count({ where: { statusId: shot.id, status: 'PENDING' } }), 0, 'one decision settles all');
    await cleanup.tick();
    assert.equal(files.has(`test-private/${key}`), false);
  });

  it('takes a live status down for everyone and tells its author', async () => {
    await connect(ravi, asha);
    await connect(sunil, asha);
    const { id } = await statuses.create(asha.id, { body: 'bad' });
    await statuses.report(ravi.id, id, { reason: 'spam' });
    const report = (await reports.list('PENDING')).reports.find((r) => r.post.id === id)!;
    notes.users.length = 0;
    await reports.resolve(actor, report.id, 'REMOVE');
    assert.deepEqual(await seenBy(sunil, asha), []);
    assert.equal(notes.users[0].userId, asha.id);
    assert.equal(await prisma.auditLog.count({ where: { targetId: id } }), 1);
  });

  it('cascades with the account', async () => {
    await connect(ravi, asha);
    const { id } = await statuses.create(asha.id, { body: 'hi' });
    await statuses.markSeen(ravi.id, id);
    await prisma.user.delete({ where: { id: ravi.id } });
    assert.equal((await statuses.viewers(asha.id, id)).total, 0);
    assert.equal((await people.summary(asha.id)).connections, 0);
    await prisma.user.delete({ where: { id: asha.id } });
    assert.equal(await prisma.runnerStatus.count({ where: { id } }), 0);
  });
});
