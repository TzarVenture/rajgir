import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { FeedMediaService } from '../src/modules/feed/feed-media.service';
import { FeedReportsService } from '../src/modules/feed/feed-reports.service';
import { FeedService } from '../src/modules/feed/feed.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { StorageService, type ObjectStore } from '../src/modules/storage/storage.service';
import { FakeNotifications } from './support/notificationsFake';

/**
 * The member feed against a real PostgreSQL database with all migrations applied: ownership of posts, files and
 * comments, what each member can see, page cursors, counts, reports and file cleanup.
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

describe('member feed (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let notes: FakeNotifications;
  let feed: FeedService;
  let media: FeedMediaService;
  let reports: FeedReportsService;
  const files = new Set<string>();
  const tag = Math.random().toString(36).slice(2, 8);
  const userIds: string[] = [];

  type V = { id: string; role: string; name: string };
  let writer: V;
  let writer2: V;
  let runner: V;
  let other: V;
  let admin: V;

  async function newUser(name: string, role: 'INFLUENCER' | 'RUNNER' | 'SUPER_ADMIN'): Promise<V> {
    const u = await prisma.user.create({
      data: { firstName: name, lastName: 'Kumar', email: `${name.toLowerCase()}-${tag}@example.com`, phone: String(Math.floor(6e9 + Math.random() * 3e9)), role, status: 'ACTIVE' },
    });
    userIds.push(u.id);
    return { id: u.id, role, name };
  }

  before(async () => {
    process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test';
    process.env.R2_PUBLIC_BUCKET = 'test-public';
    prisma = new PrismaClient({ datasources: { db: { url } } });
    const store: ObjectStore = { put: async (_b, key) => void files.add(key), remove: async (_b, key) => void files.delete(key) };
    const storage = new StorageService();
    storage.useStore(store);
    notes = new FakeNotifications();
    const db = prisma as unknown as PrismaService;
    media = new FeedMediaService(db, storage);
    feed = new FeedService(db, media, notes.asService());
    reports = new FeedReportsService(db, notes.asService());
    writer = await newUser('Asha', 'INFLUENCER');
    writer2 = await newUser('Bina', 'INFLUENCER');
    runner = await newUser('Ravi', 'RUNNER');
    other = await newUser('Sunil', 'RUNNER');
    admin = await newUser('Meera', 'SUPER_ADMIN');
  });

  after(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('publishes text, photos and a video link, and refuses empty or mixed posts', async () => {
    const a = await media.upload(writer.id, { buffer: PNG }, { width: 800, height: 600 });
    const b = await media.upload(writer.id, { buffer: PNG });
    const post = await feed.create(writer, { body: '  Long run today  ', mediaIds: [b.id, a.id] });
    assert.equal(post.body, 'Long run today');
    assert.deepEqual(post.media.map((m) => m.id), [b.id, a.id], 'photos keep the order chosen');
    assert.equal(post.canEdit, true);
    assert.ok(!JSON.stringify(post.author).includes('@'), 'no email in the feed');

    const linked = await feed.create(writer, { videoUrl: 'https://youtu.be/dQw4w9WgXcQ' });
    assert.match(linked.video!.embedUrl!, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

    assert.equal(await status(feed.create(writer, { body: '   ' })), 400);
    assert.equal(await status(feed.create(writer, { videoUrl: 'https://example.com/clip' })), 400);
    const clip = await media.upload(writer.id, { buffer: MP4 });
    const photo = await media.upload(writer.id, { buffer: PNG });
    assert.equal(await status(feed.create(writer, { mediaIds: [clip.id, photo.id] })), 400);
    assert.equal(await status(media.upload(writer.id, { buffer: Buffer.from('%PDF-1.7 not a photo') })), 400);
  });

  it('attaches only your own unused uploads, once', async () => {
    const theirs = await media.upload(writer2.id, { buffer: PNG });
    assert.equal(await status(feed.create(writer, { mediaIds: [theirs.id] })), 400);
    assert.equal(await status(media.discard(writer.id, theirs.id)), 404);
    const mine = await media.upload(writer.id, { buffer: PNG });
    await feed.create(writer, { mediaIds: [mine.id] });
    assert.equal(await status(feed.create(writer, { mediaIds: [mine.id] })), 400);
    assert.equal(await status(media.discard(writer.id, mine.id)), 404, 'a published file cannot be discarded');

    const before = files.size;
    const draft = await media.upload(writer.id, { buffer: PNG });
    await media.discard(writer.id, draft.id);
    assert.equal(files.size, before);
  });

  it('clears uploads that never became a post after a day', async () => {
    const old = await media.upload(writer2.id, { buffer: PNG });
    const row = await prisma.feedMedia.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await media.upload(writer2.id, { buffer: PNG });
    assert.equal(await prisma.feedMedia.findUnique({ where: { id: old.id } }), null);
    assert.equal(files.has(row.key), false);
  });

  it('lets only the author edit, and only the author or a super admin delete (files go too)', async () => {
    const shot = await media.upload(writer.id, { buffer: PNG });
    const { key } = await prisma.feedMedia.findUniqueOrThrow({ where: { id: shot.id } });
    const post = await feed.create(writer, { body: 'first', mediaIds: [shot.id] });
    assert.equal(await status(feed.update(runner, post.id, { body: 'hacked' })), 403);
    assert.equal(await status(feed.update(admin, post.id, { body: 'hacked' })), 403);
    const edited = await feed.update(writer, post.id, { body: 'second' });
    assert.equal(edited.body, 'second');
    assert.ok(edited.editedAt);
    assert.equal(await status(feed.remove(writer2, post.id)), 403);
    assert.equal((await feed.get(admin, post.id)).canDelete, true);
    await feed.remove(admin, post.id);
    assert.equal(files.has(key), false);
    assert.equal(await status(feed.get(writer, post.id)), 404);
  });

  it('counts a like, save and share once per member', async () => {
    const post = await feed.create(writer, { body: 'like me' });
    await feed.setLike(runner, post.id, true);
    assert.equal((await feed.setLike(runner, post.id, true)).likeCount, 1);
    assert.equal((await feed.setLike(other, post.id, true)).likeCount, 2);
    assert.equal((await feed.setLike(other, post.id, false)).likeCount, 1);
    await feed.share(runner, post.id);
    assert.equal((await feed.share(runner, post.id)).shareCount, 1);
    await feed.setSave(runner, post.id, true);
    await feed.setSave(runner, post.id, true);

    const mineView = await feed.get(runner, post.id);
    assert.deepEqual([mineView.liked, mineView.saved, mineView.likeCount, mineView.shareCount], [true, true, 1, 1]);
    assert.equal(mineView.canDelete, false);
    assert.equal((await feed.get(other, post.id)).liked, false);
    assert.deepEqual((await feed.list(runner, { filter: 'saved' })).posts.map((p) => p.id), [post.id]);
    assert.deepEqual((await feed.list(other, { filter: 'saved' })).posts, []);
    await feed.setSave(runner, post.id, false);
    assert.deepEqual((await feed.list(runner, { filter: 'saved' })).posts, []);
  });

  it('threads replies one level deep, notifies the right people and counts what shows', async () => {
    const post = await feed.create(writer, { body: 'talk' });
    notes.users.length = 0;
    const top = await feed.addComment(runner, post.id, { body: 'Nice' });
    const reply = await feed.addComment(other, post.id, { body: 'Agreed', parentId: top.id });
    const deeper = await feed.addComment(writer, post.id, { body: 'Thanks', parentId: reply.id });
    assert.equal(reply.parentId, top.id);
    assert.equal(deeper.parentId, top.id, 'a reply to a reply joins the thread');
    assert.ok(notes.users.some((n) => n.userId === writer.id && n.href === `/feed/${post.id}`));
    assert.ok(notes.users.some((n) => n.userId === runner.id));

    const list = await feed.comments(other, post.id, null);
    assert.deepEqual(list.comments.map((c) => [c.id, c.replyCount]), [[top.id, 2]]);
    assert.deepEqual((await feed.comments(other, post.id, top.id)).comments.map((c) => c.body), ['Agreed', 'Thanks']);
    assert.equal((await feed.get(other, post.id)).commentCount, 3);

    // A suspended member's thread disappears, replies under it included.
    await prisma.user.update({ where: { id: runner.id }, data: { status: 'SUSPENDED' } });
    assert.equal((await feed.get(other, post.id)).commentCount, 0);
    assert.deepEqual((await feed.comments(other, post.id, null)).comments, []);
    await prisma.user.update({ where: { id: runner.id }, data: { status: 'ACTIVE' } });

    assert.equal(await status(feed.deleteComment(other, top.id)), 403);
    assert.equal((await feed.deleteComment(writer, top.id)).commentCount, 0, 'the post author removes a thread with its replies');
  });

  it('pages newest first without repeats or gaps, also when times are equal', async () => {
    const author = await newUser('Pager', 'INFLUENCER');
    const at = new Date('2026-01-01T00:00:00.000Z');
    await prisma.feedPost.createMany({ data: Array.from({ length: 23 }, (_, i) => ({ authorId: author.id, body: `p${i}`, createdAt: at })) });
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const res = await feed.list(runner, { authorId: author.id, cursor });
      seen.push(...res.posts.map((p) => p.id));
      cursor = res.nextCursor ?? undefined;
      pages += 1;
    } while (cursor && pages < 10);
    assert.equal(pages, 3);
    assert.equal(seen.length, 23);
    assert.equal(new Set(seen).size, 23);
    assert.equal(await status(feed.list(runner, { cursor: 'nonsense' })), 400);

    await prisma.user.update({ where: { id: author.id }, data: { status: 'SUSPENDED' } });
    assert.deepEqual((await feed.list(runner, { authorId: author.id })).posts, [], 'suspended authors are hidden');
  });

  it('hides a reported post from the reporter, and from everyone once staff remove it', async () => {
    const post = await feed.create(writer, { body: 'reported' });
    assert.equal(await status(feed.report(writer, post.id, { reason: 'spam' })), 400);
    await feed.report(runner, post.id, { reason: 'spam' });
    await feed.report(runner, post.id, { reason: 'spam' });
    assert.equal(await prisma.feedReport.count({ where: { postId: post.id } }), 1);
    assert.equal(await status(feed.get(runner, post.id)), 404);
    assert.equal(await status(feed.setLike(runner, post.id, true)), 404);
    assert.equal((await feed.get(other, post.id)).id, post.id);

    const pending = (await reports.list('PENDING')).reports.find((r) => r.post.id === post.id)!;
    assert.equal(pending.post.reportCount, 1);
    notes.users.length = 0;
    await reports.resolve({ id: admin.id, email: 'meera@example.com', role: 'SUPER_ADMIN' }, pending.id, 'REMOVE');
    assert.equal(await status(feed.get(other, post.id)), 404);
    assert.equal(await status(feed.remove(writer, post.id)), 404, 'the author cannot delete the evidence');
    assert.ok(notes.users.some((n) => n.userId === writer.id));
    assert.equal((await prisma.feedReport.findUniqueOrThrow({ where: { id: pending.id } })).status, 'REMOVED');
  });
});
