import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { ChatGateway } from '../src/modules/chat/chat.gateway';
import { ChatService } from '../src/modules/chat/chat.service';
import { CommunitiesService } from '../src/modules/communities/communities.service';
import { FakeCommunityPrisma } from './support/communityFake';
import { FakeNotifications } from './support/notificationsFake';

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
  const bell = new FakeNotifications();
  const communities = new CommunitiesService(db as unknown as PrismaService, gateway, bell.asService());
  const chat = new ChatService(db as unknown as PrismaService, new FakeNotifications().asService());
  const captain = db.addCaptain('Chitra');
  const input = { name: 'Rajgir Road Runners', description: 'Weekend long runs and race-day support.', city: 'Patna', focus: 'Marathon', ground: { name: 'Gandhi Maidan', area: 'North gate', schedule: 'Sun 6 AM' } };
  return { db, communities, chat, captain, input, subscribed, unsubscribed, notified, bell };
};

describe('CommunitiesService', () => {
  it('lets a team captain create one community; the club members and the captain join its group chat', async () => {
    const { db, communities, chat, captain, input, subscribed } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bala', captain.id);
    const stranger = db.addUser('Dev');

    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id] });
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

    // Organisers may run several communities (up to 5 unless the organisers raise it).
    assert.equal((await communities.create(captain.id, input)).memberCount, 1);
  });

  it('only a team captain with a club profile can create one', async () => {
    const { db, communities, input } = setup();
    await assert.rejects(communities.create(db.addUser('Asha').id, input), ForbiddenException);
  });

  it('browse shows basic info and my status, never the chat channel to non-members', async () => {
    const { db, communities, captain, input } = setup();
    await communities.create(captain.id, input);
    const runner = db.addUser('Asha');
    const [card] = (await communities.list(runner.id)).communities;
    assert.equal(card.myStatus, 'NONE');
    assert.equal(card.channelId, null);
    assert.equal(card.memberCount, 1);
    assert.equal((await communities.list(runner.id, 'patna')).communities.length, 1);
    assert.equal((await communities.list(runner.id, 'delhi')).communities.length, 0);
  });

  it('a non-member cannot read or send before approval, and can right after', async () => {
    const { db, communities, chat, captain, input, subscribed } = setup();
    const made = await communities.create(captain.id, input);
    const runner = db.addUser('Asha');

    await assert.rejects(chat.messages(runner.id, made.channelId!), NotFoundException);
    await assert.rejects(chat.send(runner.id, made.channelId!, 'let me in'), NotFoundException);

    await communities.requestJoin(runner.id, made.id, 'I run 10K weekly');
    assert.equal((await communities.list(runner.id)).communities[0].myStatus, 'PENDING');
    await assert.rejects(chat.send(runner.id, made.channelId!, 'still pending'), NotFoundException);
    await assert.rejects(communities.requestJoin(runner.id, made.id), ConflictException);

    const [req] = await communities.listRequests(captain.id, made.id);
    assert.equal(req.note, 'I run 10K weekly');
    assert.equal(req.person.name, 'Asha Test');
    assert.equal((await communities.mine(captain.id))[0].pendingRequests, 1);

    assert.deepEqual(await communities.decide(captain.id, req.id, true), { status: 'APPROVED' });
    assert.deepEqual(subscribed.at(-1), { ids: [runner.id], channelId: made.channelId! });
    const card = (await communities.list(runner.id)).communities[0];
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
    assert.equal((await communities.list(runner.id)).communities[0].myStatus, 'REJECTED');
    await assert.rejects(chat.messages(runner.id, made.channelId!), NotFoundException);
    await assert.rejects(communities.decide(captain.id, req.id, true), ConflictException);

    await communities.requestJoin(runner.id, made.id, 'please?');
    assert.equal((await communities.list(runner.id)).communities[0].myStatus, 'PENDING');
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
    assert.ok(notified.some((n) => n.userId === runner.id && n.event === 'community:update'));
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
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });
    await assert.rejects(communities.leave(captain.id, made.id), BadRequestException);
    await assert.rejects(communities.leave(db.addUser('Dev').id, made.id), NotFoundException); // not a member

    assert.deepEqual(await communities.leave(a.id, made.id), { left: true });
    assert.deepEqual(unsubscribed.at(-1), { ids: [a.id], channelId: made.channelId! });
    await assert.rejects(chat.messages(a.id, made.channelId!), NotFoundException);
    assert.equal((await communities.list(a.id)).communities[0].myStatus, 'NONE');
    assert.equal((await communities.mine(captain.id))[0].memberCount, 1);
    await communities.requestJoin(a.id, made.id); // may ask to come back
  });

  it('members see the member list, only the owner removes people; the removed person can ask again', async () => {
    const { db, communities, chat, captain, input, notified } = setup();
    const a = db.addManaged('Asha', captain.id);
    const other = db.addCaptain('Omar', 'Other Club');
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });

    const people = await communities.members(captain.id, made.id);
    assert.deepEqual(people.map((p) => [p.name, p.isOwner]).sort(), [['Asha Test', false], ['Chitra Test', true]]);
    assert.equal((await communities.members(a.id, made.id)).length, 2); // a member sees who is in the group
    await assert.rejects(communities.members(other.id, made.id), NotFoundException); // an outsider does not
    await assert.rejects(communities.removeMember(a.id, made.id, captain.id), NotFoundException);
    await assert.rejects(communities.removeMember(other.id, made.id, a.id), NotFoundException);
    await assert.rejects(communities.removeMember(captain.id, made.id, captain.id), BadRequestException);
    await assert.rejects(communities.removeMember(captain.id, made.id, db.addUser('Dev').id), NotFoundException);

    assert.deepEqual(await communities.removeMember(captain.id, made.id, a.id), { removed: true });
    assert.deepEqual(notified.at(-1), { userId: a.id, event: 'community:update' });
    await assert.rejects(chat.send(a.id, made.channelId!, 'hi'), NotFoundException);
    assert.equal((await communities.list(a.id)).communities[0].myStatus, 'NONE');
    await communities.requestJoin(a.id, made.id);
  });

  it('the owner edits the community and its chat follows; others cannot edit', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });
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
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });
    await assert.rejects(communities.remove(a.id, made.id), NotFoundException);

    assert.deepEqual(await communities.remove(captain.id, made.id), { deleted: true });
    assert.deepEqual(unsubscribed.map((u) => u.ids[0]).sort(), [captain.id, a.id].sort());
    assert.deepEqual((await chat.listChannels(a.id)).channels, []);
    assert.deepEqual((await communities.list(a.id)).communities, []);
    const again = await communities.create(captain.id, input);
    assert.notEqual(again.id, made.id);
  });

  it('members are picked from the owner\'s own roster; nobody joins behind the owner\'s back', async () => {
    const { db, communities, captain, input } = setup();
    const mine = db.addManaged('Asha', captain.id);
    const other = db.addCaptain('Omar', 'Other Club');
    const theirs = db.addManaged('Zed', other.id);
    await assert.rejects(communities.create(captain.id, { ...input, memberIds: [mine.id, theirs.id] }), /only add runners registered under your own/);
    await assert.rejects(communities.create(captain.id, { ...input, memberIds: [db.addUser('Dev').id] }), ForbiddenException);
    const made = await communities.create(captain.id, { ...input, memberIds: [mine.id, mine.id, captain.id] });
    assert.equal(made.memberCount, 2);
    assert.equal(made.added, 1);
    db.addManaged('Late', captain.id); // registered later: not added anywhere until the owner picks them
    assert.equal((await communities.mine(captain.id))[0].memberCount, 2);
    assert.deepEqual((await communities.roster(captain.id)).map((r) => r.name).sort(), ['Asha Test', 'Late Test']);
    await assert.rejects(communities.roster(mine.id), ForbiddenException); // runners have no roster
  });
});

const staff = { id: 'staff-1', email: 'staff@example.com', role: 'SUPER_ADMIN' as any };
/** Fills a community up to `total` members (the owner included) with roster runners. */
const fill = async (db: any, communities: CommunitiesService, ownerId: string, communityId: string, total: number) => {
  const have = db.cMembers.filter((m: any) => m.communityId === communityId).length;
  const ids = Array.from({ length: total - have }, (_, i) => db.addManaged(`R${i}`, ownerId).id);
  if (ids.length) await communities.addManagedRunners(ownerId, communityId, ids);
};

describe('communities: who can create', () => {
  it('approved schools and companies can create; unapproved ones cannot', async () => {
    const { db, communities, input } = setup();
    const school = await communities.create(db.addSchool('Sunil').id, input);
    assert.equal(school.clubName, 'Nalanda Public School');
    const company = await communities.create(db.addCompany('Kiran').id, input);
    assert.equal(company.clubName, 'Bihar Steel Ltd');
    await assert.rejects(communities.create(db.addSchool('Pending', 'New School', 'pending').id, input), /must be approved/);
    await assert.rejects(communities.create(db.addCompany('Rejected', 'New Co', 'rejected').id, input), /must be approved/);
  });

  it('schools and companies pick their own students or employees', async () => {
    const { db, communities, input } = setup();
    const school = db.addSchool('Sunil');
    const student = db.addManaged('Student', school.id);
    const made = await communities.create(school.id, { ...input, memberIds: [student.id] });
    assert.equal((await communities.mine(school.id))[0].memberCount, 2);
    assert.equal(made.maxMembers, 100);
  });

  it('a private community must start with at least one of the owner\'s runners', async () => {
    const { db, communities, input } = setup();
    const company = db.addCompany('Kiran');
    await assert.rejects(communities.create(company.id, { ...input, visibility: 'PRIVATE' }), /needs at least one of your registered runners/);
    const staffer = db.addManaged('Staffer', company.id);
    const made = await communities.create(company.id, { ...input, visibility: 'PRIVATE', memberIds: [staffer.id] });
    assert.equal(made.visibility, 'PRIVATE');
    assert.equal(made.memberCount, 2);
  });
});

describe('communities: member limit', () => {
  it('creation takes at most 99 picked runners (the owner takes a seat) and tells them they were added', async () => {
    const { db, communities, captain, input, bell } = setup();
    const ids = Array.from({ length: 100 }, (_, i) => db.addManaged(`R${i}`, captain.id).id);
    await assert.rejects(communities.create(captain.id, { ...input, memberIds: ids }), /select at most 99 runners/);
    const made = await communities.create(captain.id, { ...input, memberIds: ids.slice(0, 99) });
    assert.equal(made.memberCount, 100);
    assert.equal(made.isFull, true);
    assert.equal(bell.bulk.at(-1)!.userIds.length, 99);
  });

  it('a full community refuses join requests and approvals; the request stays open', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const early = db.addUser('Early');
    await communities.requestJoin(early.id, made.id);
    await fill(db, communities, captain.id, made.id, 100);

    await assert.rejects(communities.requestJoin(db.addUser('Late').id, made.id), /community is full/);
    const [req] = await communities.listRequests(captain.id, made.id);
    await assert.rejects(communities.decide(captain.id, req.id, true), /community is full/);
    assert.equal((await communities.listRequests(captain.id, made.id)).length, 1, 'still waiting');
    await communities.decide(captain.id, req.id, false); // rejecting always works
  });

  it('the owner adds runners all-or-nothing within the free seats', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    await fill(db, communities, captain.id, made.id, 98);
    const three = [1, 2, 3].map((i) => db.addManaged(`X${i}`, captain.id).id);
    await assert.rejects(communities.addManagedRunners(captain.id, made.id, three), /Only 2 places left/);
    assert.equal((await communities.mine(captain.id))[0].memberCount, 98, 'nothing added');
    assert.deepEqual(await communities.addManagedRunners(captain.id, made.id, three.slice(0, 2)), { added: 2 });
  });

  it('owners appeal for more seats; an admin approves (or sets a number) and new members fit', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    await fill(db, communities, captain.id, made.id, 100);

    await assert.rejects(communities.requestLimitIncrease(captain.id, made.id, 100, 'We have more runners now.'), BadRequestException);
    await assert.rejects(communities.requestLimitIncrease(db.addUser('Dev').id, made.id, 150, 'Not mine at all.'), NotFoundException);
    const asked = await communities.requestLimitIncrease(captain.id, made.id, 150, 'All our runners train together.');
    assert.equal(asked.limitAppeal?.status, 'PENDING');
    await assert.rejects(communities.requestLimitIncrease(captain.id, made.id, 200, 'Even more runners now.'), ConflictException);

    const listed = await communities.adminList({ filter: 'appeals' });
    assert.deepEqual(listed.communities.map((c) => [c.id, c.limitAppeal.requested]), [[made.id, 150]]);
    assert.equal(listed.pendingAppeals, 1);

    assert.deepEqual(await communities.reviewLimitAppeal(made.id, 'approve', 120, staff), { id: made.id, status: 'APPROVED', maxMembers: 120 });
    assert.equal(db.audits.at(-1).action, 'APPROVE_COMMUNITY_LIMIT');
    await assert.rejects(communities.reviewLimitAppeal(made.id, 'approve', undefined, staff), ConflictException);
    await communities.requestJoin(db.addUser('Newcomer').id, made.id);

    await communities.requestLimitIncrease(captain.id, made.id, 300, 'Growing again for race season.');
    await communities.reviewLimitAppeal(made.id, 'reject', undefined, staff);
    assert.equal((await communities.mine(captain.id))[0].maxMembers, 120);
  });
});

describe('communities: private', () => {
  it('a private community is invisible to outsiders and takes no join requests', async () => {
    const { db, communities, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, { ...input, visibility: 'PRIVATE', memberIds: [a.id] });
    const stranger = db.addUser('Dev');
    assert.deepEqual((await communities.list(stranger.id)).communities, []);
    await assert.rejects(communities.requestJoin(stranger.id, made.id), NotFoundException);
    // Members (and the owner) still see it.
    assert.equal((await communities.list(a.id)).communities[0].visibility, 'PRIVATE');
    const late = db.addManaged('Late', captain.id);
    assert.deepEqual(await communities.addManagedRunners(captain.id, made.id, [late.id]), { added: 1 });
  });

  it('switching to private declines open requests and tells the people who asked', async () => {
    const { db, communities, captain, input, bell } = setup();
    const made = await communities.create(captain.id, input);
    const asker = db.addUser('Asha');
    await communities.requestJoin(asker.id, made.id);
    await communities.update(captain.id, made.id, { visibility: 'PRIVATE' });
    assert.equal((await communities.listRequests(captain.id, made.id)).length, 0);
    assert.deepEqual(bell.bulk.at(-1)!.userIds, [asker.id]);
    assert.deepEqual((await communities.list(asker.id)).communities, []);
  });
});

describe('communities: owner notifications and request checks', () => {
  it('the owner gets a bell notification for each join request', async () => {
    const { db, communities, captain, input, bell } = setup();
    const made = await communities.create(captain.id, input);
    await communities.requestJoin(db.addUser('Asha').id, made.id);
    assert.deepEqual(bell.bulk.at(-1)!.userIds, [captain.id]);
    assert.equal(bell.bulk.at(-1)!.title, 'New community join request');
    // Managers answer requests in their panel, not on the member-facing community page.
    assert.equal(bell.bulk.at(-1)!.href, `/dashboard/communities/${made.id}?tab=requests`);
  });

  it('approving someone who has since been suspended is refused', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const asker = db.addUser('Asha');
    await communities.requestJoin(asker.id, made.id);
    asker.status = 'SUSPENDED';
    const [req] = await communities.listRequests(captain.id, made.id);
    await assert.rejects(communities.decide(captain.id, req.id, true), /no longer join/);
  });
});

describe('communities: moderation', () => {
  it('a frozen community is hidden, takes no one new, and its chat is read-only', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });
    await communities.setFrozen(made.id, true, 'Spam in the chat', staff);
    assert.equal(db.audits.at(-1).action, 'FREEZE_COMMUNITY');

    assert.deepEqual((await communities.list(db.addUser('Dev').id)).communities, []);
    await assert.rejects(communities.requestJoin(db.addUser('Eve').id, made.id), ForbiddenException);
    await assert.rejects(communities.addManagedRunners(captain.id, made.id, [db.addManaged('New', captain.id).id]), ForbiddenException);
    await assert.rejects(chat.send(a.id, made.channelId!, 'hello?'), /frozen/);
    const channel = (await chat.listChannels(a.id)).channels[0];
    assert.equal(channel.canPost, false);
    assert.equal((await communities.mine(captain.id))[0].frozenReason, 'Spam in the chat');
    await communities.removeMember(captain.id, made.id, a.id); // shrinking is still allowed

    await communities.setFrozen(made.id, false, undefined, staff);
    await communities.requestJoin(db.addUser('Fay').id, made.id);
  });

  it('deleting keeps the messages for moderation but closes the chat; admins can delete with a reason', async () => {
    const { db, communities, chat, captain, input, bell } = setup();
    const a = db.addManaged('Asha', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id] });
    await chat.send(a.id, made.channelId!, 'kept for moderators');
    await communities.remove(captain.id, made.id);
    assert.equal(db.messages.length, 1);
    assert.equal(db.channels.find((c) => c.id === made.channelId)!.isArchived, true);
    await assert.rejects(chat.messages(a.id, made.channelId!), NotFoundException);
    assert.equal((await communities.adminList({ filter: 'deleted' })).communities.length, 1);

    const again = await communities.create(captain.id, input);
    await communities.adminDelete(again.id, 'Impersonating another club', staff);
    assert.match(bell.users.at(-1)!.message, /Impersonating another club/);
    assert.equal(db.audits.at(-1).action, 'DELETE_COMMUNITY');
  });

  it('the owner can remove any message in their community chat; other members cannot', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bala', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id] });
    const msg = await chat.send(a.id, made.channelId!, 'off-topic');
    await assert.rejects(chat.remove(b.id, msg.id), ForbiddenException);
    await chat.remove(captain.id, msg.id);
    assert.equal((await chat.listChannels(captain.id)).channels[0].canModerate, true);
    assert.equal((await chat.listChannels(a.id)).channels[0].canModerate, false);
  });

  it('members can report someone in a community chat', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bala', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id] });
    await chat.send(b.id, made.channelId!, 'rude message');
    await assert.rejects(chat.report(a.id, made.channelId!, 'Harassment or abuse'), BadRequestException);
    await assert.rejects(chat.report(a.id, made.channelId!, 'Harassment or abuse', undefined, a.id), BadRequestException);
    await assert.rejects(chat.report(a.id, made.channelId!, 'Harassment or abuse', undefined, db.addUser('Out').id), NotFoundException);
    const { id } = await chat.report(a.id, made.channelId!, 'Harassment or abuse', 'see above', b.id);
    const saved = db.reports.find((r: any) => r.id === id);
    assert.equal(saved.reportedUserId, b.id);
    assert.equal(saved.evidence.length, 1);
  });
});

describe('communities: admins and group permissions', () => {
  it('the owner makes a member an admin; the admin answers requests and edits the info, but not owner settings', async () => {
    const { db, communities, captain, input, bell } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bina', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id] });
    await assert.rejects(communities.setMemberRole(a.id, made.id, b.id, 'ADMIN'), NotFoundException); // only the owner appoints
    const promoted = await communities.setMemberRole(captain.id, made.id, a.id, 'ADMIN');
    assert.equal(promoted.memberRole, 'ADMIN');
    await assert.rejects(communities.setMemberRole(captain.id, made.id, a.id, 'ADMIN'), ConflictException);
    await assert.rejects(communities.setMemberRole(captain.id, made.id, captain.id, 'MEMBER'), BadRequestException);

    const detail = await communities.detail(a.id, made.id);
    assert.equal(detail.myRole, 'ADMIN');
    assert.equal(detail.adminCount, 1);

    const asker = db.addUser('Dev');
    await communities.requestJoin(asker.id, made.id);
    assert.deepEqual([...bell.bulk.at(-1)!.userIds].sort(), [a.id, captain.id].sort()); // owner and admins are told
    const [req] = await communities.listRequests(a.id, made.id);
    assert.deepEqual(await communities.decide(a.id, req.id, true), { status: 'APPROVED' });
    await assert.rejects(communities.listRequests(b.id, made.id), NotFoundException); // a plain member cannot

    assert.equal((await communities.update(a.id, made.id, { name: 'Admin Renamed' })).name, 'Admin Renamed');
    await assert.rejects(communities.update(a.id, made.id, { visibility: 'PRIVATE' }), ForbiddenException);
    await assert.rejects(communities.update(a.id, made.id, { adminsOnlyPost: true }), ForbiddenException);
    await assert.rejects(communities.remove(a.id, made.id), NotFoundException); // deleting is the owner's
  });

  it('an admin removes ordinary members but never the owner or another admin', async () => {
    const { db, communities, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bina', captain.id);
    const c = db.addManaged('Chand', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id, c.id] });
    await communities.setMemberRole(captain.id, made.id, a.id, 'ADMIN');
    await communities.setMemberRole(captain.id, made.id, b.id, 'ADMIN');
    await assert.rejects(communities.removeMember(a.id, made.id, captain.id), ForbiddenException);
    await assert.rejects(communities.removeMember(a.id, made.id, b.id), ForbiddenException);
    assert.deepEqual(await communities.removeMember(a.id, made.id, c.id), { removed: true });
    // Dismissed admins lose the powers.
    await communities.setMemberRole(captain.id, made.id, a.id, 'MEMBER');
    await assert.rejects(communities.listRequests(a.id, made.id), NotFoundException);
  });

  it('with "only admins can send", members read but cannot post; the owner and admins can', async () => {
    const { db, communities, chat, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bina', captain.id);
    const made = await communities.create(captain.id, { ...input, adminsOnlyPost: true, memberIds: [a.id, b.id] });
    assert.equal(made.adminsOnlyPost, true);
    await communities.setMemberRole(captain.id, made.id, a.id, 'ADMIN');
    await assert.rejects(chat.send(b.id, made.channelId!, 'hi'), /Only admins/);
    await chat.send(a.id, made.channelId!, 'Admin update');
    await chat.send(captain.id, made.channelId!, 'Owner update');
    const forMember = (await chat.listChannels(b.id)).channels.find((c) => c.id === made.channelId)!;
    assert.equal(forMember.canPost, false);
    assert.equal(forMember.adminsOnly, true);
    const forAdmin = (await chat.listChannels(a.id)).channels.find((c) => c.id === made.channelId)!;
    assert.equal(forAdmin.canPost, true);
    assert.equal(forAdmin.canModerate, true);

    await communities.update(captain.id, made.id, { adminsOnlyPost: false });
    await chat.send(b.id, made.channelId!, 'Now I can talk');
  });

  it('the info page hides private communities from outsiders and shows public ones', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    const outsider = db.addUser('Dev');
    const seen = await communities.detail(outsider.id, made.id);
    assert.equal(seen.myRole, null);
    assert.equal(seen.channelId, null);
    assert.equal(seen.pendingRequests, 0);
    await communities.update(captain.id, made.id, { visibility: 'PRIVATE' });
    await assert.rejects(communities.detail(outsider.id, made.id), NotFoundException);
    assert.equal((await communities.detail(captain.id, made.id)).ownerName, 'Chitra Test');
  });
});

describe('communities: how many an organiser may own', () => {
  it('an organiser owns up to 5 live communities; deleting one frees a place', async () => {
    const { communities, captain, input } = setup();
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await communities.create(captain.id, { ...input, name: `Group ${i}` }));
    assert.deepEqual(await communities.quota(captain.id), {
      max: 5, used: 5, remaining: 0,
      appeal: { status: 'NONE', requested: null, reason: null, submittedAt: null, decidedAt: null, note: null },
    });
    await assert.rejects(communities.create(captain.id, input), /You can own up to 5 communities/);
    await communities.remove(captain.id, made[0].id);
    assert.equal((await communities.create(captain.id, input)).myRole, 'OWNER');
  });

  it('only organisers have a quota or can appeal', async () => {
    const { db, communities } = setup();
    const runner = db.addUser('Asha');
    await assert.rejects(communities.quota(runner.id), ForbiddenException);
    await assert.rejects(communities.requestQuotaIncrease(runner.id, 8, 'I want more groups please.'), ForbiddenException);
  });

  it('appeal for more: submit, edit, withdraw, submit again; an admin approves a number and the organiser can create more', async () => {
    const { db, communities, captain, input, bell } = setup();
    for (let i = 0; i < 5; i++) await communities.create(captain.id, { ...input, name: `Group ${i}` });

    await assert.rejects(communities.requestQuotaIncrease(captain.id, 5, 'One per training squad.'), BadRequestException);
    await assert.rejects(communities.requestQuotaIncrease(captain.id, 51, 'One per training squad.'), BadRequestException);
    await assert.rejects(communities.updateQuotaAppeal(captain.id, 8, 'Nothing open yet.'), NotFoundException);
    await assert.rejects(communities.withdrawQuotaAppeal(captain.id), NotFoundException);

    const asked = await communities.requestQuotaIncrease(captain.id, 8, 'One per training squad.');
    assert.equal(asked.appeal.status, 'PENDING');
    assert.match(bell.admins.at(-1)!.message, /Rajgir Road Runners asks to own 8 communities/);
    await assert.rejects(communities.requestQuotaIncrease(captain.id, 9, 'Even more squads now.'), ConflictException);

    const edited = await communities.updateQuotaAppeal(captain.id, 10, 'One per squad, plus coaches.');
    assert.deepEqual([edited.appeal.requested, edited.appeal.reason], [10, 'One per squad, plus coaches.']);
    assert.equal((await communities.withdrawQuotaAppeal(captain.id)).appeal.status, 'NONE');
    assert.equal((await communities.adminQuotaAppeals()).pending, 0);

    await communities.requestQuotaIncrease(captain.id, 10, 'One per squad, plus coaches.');
    const listed = await communities.adminQuotaAppeals();
    assert.equal(listed.pending, 1);
    assert.deepEqual(listed.appeals.map((a) => [a.organisation, a.used, a.max, a.appeal.requested]), [['Rajgir Road Runners', 5, 5, 10]]);

    await assert.rejects(communities.reviewQuotaAppeal(captain.id, 'approve', 5, undefined, staff), BadRequestException);
    const decided = await communities.reviewQuotaAppeal(captain.id, 'approve', 7, 'Seven is enough for now.', staff);
    assert.deepEqual(decided, { userId: captain.id, status: 'APPROVED', max: 7 });
    assert.equal(db.audits.at(-1).action, 'APPROVE_COMMUNITY_QUOTA');
    assert.match(bell.users.at(-1)!.message, /up to 7 communities. Note from the organisers: Seven is enough/);
    await assert.rejects(communities.reviewQuotaAppeal(captain.id, 'reject', undefined, undefined, staff), ConflictException);

    const quota = await communities.quota(captain.id);
    assert.deepEqual([quota.max, quota.remaining, quota.appeal.status, quota.appeal.note], [7, 2, 'APPROVED', 'Seven is enough for now.']);
    await communities.create(captain.id, input);

    await communities.requestQuotaIncrease(captain.id, 12, 'Adding school squads next term.');
    await communities.reviewQuotaAppeal(captain.id, 'reject', undefined, undefined, staff);
    assert.deepEqual([(await communities.quota(captain.id)).max, (await communities.adminQuotaAppeals('all')).appeals[0].appeal.status], [7, 'REJECTED']);
  });
});

describe('communities: member limit request changes', () => {
  it('the owner edits or withdraws an open member-limit request; others cannot', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    await assert.rejects(communities.updateLimitAppeal(captain.id, made.id, 150, 'Nothing open yet.'), NotFoundException);
    await communities.requestLimitIncrease(captain.id, made.id, 150, 'All our runners train together.');
    await assert.rejects(communities.updateLimitAppeal(db.addUser('Dev').id, made.id, 200, 'Not my community.'), NotFoundException);
    await assert.rejects(communities.updateLimitAppeal(captain.id, made.id, 100, 'Too small a number.'), BadRequestException);
    const edited = await communities.updateLimitAppeal(captain.id, made.id, 220, 'Our school joins too.');
    assert.deepEqual([edited.limitAppeal?.requested, edited.limitAppeal?.reason], [220, 'Our school joins too.']);
    assert.equal((await communities.withdrawLimitAppeal(captain.id, made.id)).limitAppeal?.status, 'NONE');
    await assert.rejects(communities.withdrawLimitAppeal(captain.id, made.id), NotFoundException);
    assert.equal((await communities.adminList({ filter: 'appeals' })).pendingAppeals, 0);
  });
});

describe('communities: where the group runs (ground)', () => {
  it('saves the ground at creation and shows it to visitors, in Discover and to admins', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, {
      ...input,
      ground: { name: 'Patliputra Stadium', area: 'North gate', mapUrl: 'https://maps.app.goo.gl/abc123', schedule: 'Sun 6 AM', meetingNote: 'Near the statue' },
    });
    assert.deepEqual(made.ground && { ...made.ground, id: 'x' }, { id: 'x', name: 'Patliputra Stadium', area: 'North gate', mapUrl: 'https://maps.app.goo.gl/abc123', schedule: 'Sun 6 AM', meetingNote: 'Near the statue' });

    const visitor = db.addUser('Dev');
    assert.equal((await communities.detail(visitor.id, made.id)).ground?.name, 'Patliputra Stadium');
    // Discover search finds the community by its ground's name or area.
    assert.deepEqual((await communities.list(visitor.id, 'patliputra')).communities.map((c) => c.id), [made.id]);
    assert.deepEqual((await communities.list(visitor.id, 'north gate')).communities.map((c) => c.id), [made.id]);
    assert.equal((await communities.list(visitor.id, 'nowhere stadium')).communities.length, 0);
    assert.equal((await communities.adminList({ q: 'patliputra' })).communities[0].groundName, 'Patliputra Stadium');
  });

  it('the owner and group admins change the ground (still one); a plain member cannot; other info is untouched', async () => {
    const { db, communities, captain, input } = setup();
    const a = db.addManaged('Asha', captain.id);
    const b = db.addManaged('Bina', captain.id);
    const made = await communities.create(captain.id, { ...input, memberIds: [a.id, b.id] });
    await communities.setMemberRole(captain.id, made.id, a.id, 'ADMIN');

    const byAdmin = await communities.update(a.id, made.id, { ground: { name: 'Rajgir Sports Complex', schedule: 'Wed 6:30 AM' } });
    assert.deepEqual([byAdmin.ground?.name, byAdmin.ground?.schedule, byAdmin.ground?.area], ['Rajgir Sports Complex', 'Wed 6:30 AM', null]);
    assert.equal(byAdmin.name, input.name);
    assert.equal(db.grounds.filter((g) => g.communityId === made.id).length, 1); // replaced, not added

    assert.equal((await communities.update(captain.id, made.id, { ground: { name: 'Venu Van' } })).ground?.name, 'Venu Van');
    await assert.rejects(communities.update(b.id, made.id, { ground: { name: 'My park' } }), NotFoundException);
    // Renaming alone keeps the ground.
    assert.equal((await communities.update(captain.id, made.id, { name: 'Renamed Runners' })).ground?.name, 'Venu Van');
  });

  it('an older community without a ground gets its first one through Settings', async () => {
    const { db, communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    db.grounds = []; // as if created before grounds existed
    assert.equal((await communities.detail(captain.id, made.id)).ground, null);
    assert.equal((await communities.update(captain.id, made.id, { ground: { name: 'Gandhi Maidan' } })).ground?.name, 'Gandhi Maidan');
  });

  it('the ground cannot be changed while the community is frozen', async () => {
    const { communities, captain, input } = setup();
    const made = await communities.create(captain.id, input);
    await communities.setFrozen(made.id, true, 'Spam', staff);
    await assert.rejects(communities.update(captain.id, made.id, { ground: { name: 'Elsewhere' } }), ForbiddenException);
  });
});
