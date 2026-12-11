import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { ChatGateway } from '../src/modules/chat/chat.gateway';
import { ChatService } from '../src/modules/chat/chat.service';
import { CommunitiesService } from '../src/modules/communities/communities.service';
import { FakeCommunityPrisma } from './support/communityFake';
import { noopNotifications } from './support/notificationsStub';

const setup = () => {
  const db = new FakeCommunityPrisma();
  const subscribed: { ids: string[]; channelId: string }[] = [];
  const unsubscribed: { ids: string[]; channelId: string }[] = [];
  const notified: { userId: string; event: string }[] = [];
  const gateway = {
    subscribe: async (ids: string[], channelId: string) => void subscribed.push({ ids, channelId }),
    unsubscribe: async (ids: string[], channelId: string) => void unsubscribed.push({ ids, channelId }),
    notifyUser: (userId: string, event: string) => void notified.push({ userId, event }),
  } as unknown as ChatGateway;
  const communities = new CommunitiesService(db as unknown as PrismaService, gateway);
  const chat = new ChatService(db as unknown as PrismaService, noopNotifications);
  const captain = db.addCaptain('Chitra');
  const input = { name: 'Rajgir Road Runners', description: 'Weekend long runs and race-day support.', city: 'Patna', focus: 'Marathon' };
  return { db, communities, chat, captain, input, subscribed, unsubscribed, notified };
};

describe('CommunitiesService', () => {
  it('lets a team captain create one community; the club members and the captain join its group chat', async () => {
    const { db, communities, chat, captain, input, subscribed } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bala', captain.id);
    const stranger = db.addUser('Dev');

    const made = await communities.create(captain.id, input);
    assert.equal(made.myStatus, 'OWNER');
    assert.equal(made.memberCount, 3);
    assert.equal(made.clubName, 'Rajgir Road Runners');
    assert.ok(made.channelId);
    assert.match(db.channels.find((c) => c.id === made.channelId)!.slug, /^community-/); // the DB requires a slug on non-direct channels
    assert.deepEqual(subscribed[0].ids.sort(), [captain.id, a.id, b.id].sort());

    // Members see and can use the group chat; an outsider cannot.
    const list = await chat.listChannels(a.id);
    assert.deepEqual(list.channels.map((c) => [c.kind, c.name, c.memberCount, c.canPost]), [['COMMUNITY', 'Rajgir Road Runners', 3, true]]);
    await chat.send(a.id, made.channelId!, 'hello club');
    assert.equal((await chat.messages(b.id, made.channelId!)).messages.length, 1);
    assert.deepEqual((await chat.listChannels(stranger.id)).channels, []);

    await assert.rejects(communities.create(captain.id, input), ConflictException);
  });

  it('only a team captain with a club profile can create one', async () => {
    const { db, communities, input } = setup();
    await assert.rejects(communities.create(db.addUser('Asha').id, input), ForbiddenException);
  });

  it('browse shows basic info and my status, never the chat channel to non-members', async () => {
    const { db, communities, captain, input } = setup();
    await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    const [card] = await communities.list(runner.id);
    assert.equal(card.myStatus, 'NONE');
    assert.equal(card.channelId, null);
    assert.equal(card.memberCount, 1);
    assert.equal((await communities.list(runner.id, 'patna')).length, 1);
    assert.equal((await communities.list(runner.id, 'delhi')).length, 0);
  });

  it('a non-member cannot read or send before approval, and can right after', async () => {
    const { db, communities, chat, captain, input, subscribed } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');

    await assert.rejects(chat.messages(runner.id, made.channelId!), NotFoundException);
    await assert.rejects(chat.send(runner.id, made.channelId!, 'let me in'), NotFoundException);

    await communities.requestJoin(runner.id, made.id, 'I run 10K weekly');
    assert.equal((await communities.list(runner.id))[0].myStatus, 'PENDING');
    await assert.rejects(chat.send(runner.id, made.channelId!, 'still pending'), NotFoundException);
    await assert.rejects(communities.requestJoin(runner.id, made.id), ConflictException);

    const [req] = await communities.listRequests(captain.id, made.id);
    assert.equal(req.note, 'I run 10K weekly');
    assert.equal(req.person.name, 'Asha Test');
    assert.equal((await communities.mine(captain.id))[0].pendingRequests, 1);

    assert.deepEqual(await communities.decide(captain.id, req.id, true), { status: 'APPROVED' });
    assert.deepEqual(subscribed.at(-1), { ids: [runner.id], channelId: made.channelId! });
    const card = (await communities.list(runner.id))[0];
    assert.equal(card.myStatus, 'MEMBER');
    assert.equal(card.channelId, made.channelId);
    assert.equal(card.memberCount, 2);
    await chat.send(runner.id, made.channelId!, 'thanks!');
    assert.equal((await chat.messages(captain.id, made.channelId!)).messages.length, 1);
    assert.equal((await communities.listRequests(captain.id, made.id)).length, 0);
  });

  it('a rejected person stays out, sees Rejected, and may ask again', async () => {
    const { db, communities, chat, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    await communities.requestJoin(runner.id, made.id);
    const [req] = await communities.listRequests(captain.id, made.id);
    assert.deepEqual(await communities.decide(captain.id, req.id, false), { status: 'REJECTED' });
    assert.equal((await communities.list(runner.id))[0].myStatus, 'REJECTED');
    await assert.rejects(chat.messages(runner.id, made.channelId!), NotFoundException);
    await assert.rejects(communities.decide(captain.id, req.id, true), ConflictException);

    await communities.requestJoin(runner.id, made.id, 'please?');
    assert.equal((await communities.list(runner.id))[0].myStatus, 'PENDING');
  });

  it('only the owner sees or answers requests; members cannot ask to join again', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    const other = db.addCaptain('Omar', 'Other Club');
    await communities.requestJoin(runner.id, made.id);
    const [req] = await communities.listRequests(captain.id, made.id);

    await assert.rejects(communities.listRequests(runner.id, made.id), NotFoundException);
    await assert.rejects(communities.listRequests(other.id, made.id), NotFoundException);
    await assert.rejects(communities.decide(other.id, req.id, true), NotFoundException);
    await assert.rejects(communities.decide(runner.id, req.id, true), NotFoundException);
    await assert.rejects(communities.requestJoin(captain.id, made.id), ConflictException);
    await assert.rejects(communities.requestJoin(runner.id, '00000000-0000-4000-8000-000000000000'), NotFoundException);
    await assert.rejects(communities.list(db.addUser('Sus', 'RUNNER', 'SUSPENDED').id), ForbiddenException);
  });

  it('tells the owner about a new request and the person about the answer, live', async () => {
    const { db, communities, captain, input, notified } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    await communities.requestJoin(runner.id, made.id);
    assert.deepEqual(notified.at(-1), { userId: captain.id, event: 'community:update' });
    const [req] = await communities.listRequests(captain.id, made.id);
    await communities.decide(captain.id, req.id, true);
    assert.deepEqual(notified.at(-1), { userId: runner.id, event: 'community:update' });
  });

  it('a request can only be answered once, even when approve and reject arrive together', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    await communities.requestJoin(runner.id, made.id);
    const [req] = await communities.listRequests(captain.id, made.id);
    const results = await Promise.allSettled([communities.decide(captain.id, req.id, true), communities.decide(captain.id, req.id, false)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
  });

  it('a member can leave and loses the chat; the owner cannot leave', async () => {
    const { db, communities, chat, captain, input, unsubscribed } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, input);
    await assert.rejects(communities.leave(captain.id, made.id), BadRequestException);
    await assert.rejects(communities.leave(db.addUser('Dev').id, made.id), NotFoundException); // not a member

    assert.deepEqual(await communities.leave(a.id, made.id), { left: true });
    assert.deepEqual(unsubscribed.at(-1), { ids: [a.id], channelId: made.channelId! });
    await assert.rejects(chat.messages(a.id, made.channelId!), NotFoundException);
    assert.equal((await communities.list(a.id))[0].myStatus, 'NONE');
    assert.equal((await communities.mine(captain.id))[0].memberCount, 1);
    await communities.requestJoin(a.id, made.id); // may ask to come back
  });

  it('only the owner sees the member list and removes people; the removed person can ask again', async () => {
    const { db, communities, chat, captain, input, notified } = setup();
    const a = db.addManaged('Asha', captain.id);
    const other = db.addCaptain('Omar', 'Other Club');
    const made = await communities.create(captain.id, input);

    const people = await communities.members(captain.id, made.id);
    assert.deepEqual(people.map((p) => [p.name, p.isOwner]).sort(), [['Asha Test', false], ['Chitra Test', true]]);
    await assert.rejects(communities.members(a.id, made.id), NotFoundException);
    await assert.rejects(communities.removeMember(a.id, made.id, captain.id), NotFoundException);
    await assert.rejects(communities.removeMember(other.id, made.id, a.id), NotFoundException);
    await assert.rejects(communities.removeMember(captain.id, made.id, captain.id), BadRequestException);
    await assert.rejects(communities.removeMember(captain.id, made.id, db.addUser('Dev').id), NotFoundException);

    assert.deepEqual(await communities.removeMember(captain.id, made.id, a.id), { removed: true });
    assert.deepEqual(notified.at(-1), { userId: a.id, event: 'community:update' });
    await assert.rejects(chat.send(a.id, made.channelId!, 'hi'), NotFoundException);
    assert.equal((await communities.list(a.id))[0].myStatus, 'NONE');
    await communities.requestJoin(a.id, made.id);
  });

  it('the owner edits the community and its chat follows; others cannot edit', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, input);
    await assert.rejects(communities.update(a.id, made.id, { name: 'Hijack' }), NotFoundException);
    await assert.rejects(communities.update(captain.id, made.id, {}), BadRequestException);

    const edited = await communities.update(captain.id, made.id, { name: 'Rajgir Night Runners', focus: '' });
    assert.equal(edited.name, 'Rajgir Night Runners');
    assert.equal(edited.focus, null);
    assert.equal((await chat.listChannels(a.id)).channels[0].name, 'Rajgir Night Runners');
  });

  it('the owner deletes the community, chat access ends for everyone, and they may create a new one', async () => {
    const { db, communities, chat, captain, input, unsubscribed } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, input);
    await assert.rejects(communities.remove(a.id, made.id), NotFoundException);

    assert.deepEqual(await communities.remove(captain.id, made.id), { deleted: true });
    assert.deepEqual(unsubscribed.map((u) => u.ids[0]).sort(), [captain.id, a.id].sort());
    assert.deepEqual((await chat.listChannels(a.id)).channels, []);
    assert.deepEqual(await communities.list(a.id), []);
    const again = await communities.create(captain.id, input);
    assert.notEqual(again.id, made.id);
  });

  it('runners the captain adds later join the community and its chat; it never throws', async () => {
    const { db, communities, chat, captain, input, subscribed } = setup();
    const made = await communities.create(captain.id, input);
    const late = db.addManaged('Late', captain.id);
    await communities.addClubMembers(captain.id, [late.id]);
    assert.deepEqual(subscribed.at(-1), { ids: [late.id], channelId: made.channelId! });
    assert.equal((await chat.listChannels(late.id)).channels.length, 1);
    await communities.addClubMembers(captain.id, [late.id]); // twice is fine

    const noCommunity = db.addCaptain('Omar', 'Other Club');
    await communities.addClubMembers(noCommunity.id, [late.id]); // no community: nothing happens
    await communities.addClubMembers('not-a-user', []);
  });
});
