import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { FakeChatPrisma } from './chatFake';

/** Chat fake plus the community tables CommunitiesService uses. */
export class FakeCommunityPrisma extends FakeChatPrisma {
  extra = new Map<string, { registeredByUserId?: string | null; teamName?: string }>();
  communities: any[] = [];
  cMembers: { communityId: string; userId: string; role: string; joinedAt: Date }[] = [];
  requests: any[] = [];

  addCaptain(firstName: string, teamName = 'Rajgir Road Runners') {
    const u = this.addUser(firstName, 'TEAM_CAPTAIN');
    this.extra.set(u.id, { teamName });
    return u;
  }
  addManaged(firstName: string, captainId: string) {
    const u = this.addUser(firstName, 'RUNNER');
    this.extra.set(u.id, { registeredByUserId: captainId });
    return u;
  }

  private userWithExtra(u: any) {
    const x = this.extra.get(u.id);
    return { ...u, registeredByUserId: x?.registeredByUserId ?? null, teamProfile: x?.teamName ? { teamName: x.teamName } : null };
  }

  user = {
    findUnique: async ({ where }: any) => {
      const u = this.users.find((x) => x.id === where.id);
      return u ? this.userWithExtra(u) : null;
    },
    findMany: async ({ where }: any) => this.users.filter((u) => this.extra.get(u.id)?.registeredByUserId === where.registeredByUserId),
  };

  $transaction = async (fn: (tx: this) => Promise<any>) => fn(this);

  community = {
    findUnique: async ({ where }: any) => {
      const c = this.communities.find((x) => (where.id ? x.id === where.id : x.ownerId === where.ownerId));
      return c ? { ...c, channel: this.channelOf(c.id) } : null;
    },
    create: async ({ data }: any) => {
      if (this.communities.some((c) => c.ownerId === data.ownerId)) throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 't' });
      const c = { id: randomUUID(), focus: null, createdAt: new Date(), ...data };
      this.communities.push(c);
      return c;
    },
    update: async ({ where, data }: any) => Object.assign(this.communities.find((c) => c.id === where.id), data),
    delete: async ({ where }: any) => {
      const channel = this.channels.find((c) => c.communityId === where.id);
      this.communities = this.communities.filter((c) => c.id !== where.id);
      this.cMembers = this.cMembers.filter((m) => m.communityId !== where.id);
      this.requests = this.requests.filter((r) => r.communityId !== where.id);
      if (channel) {
        this.channels = this.channels.filter((c) => c !== channel);
        this.members = this.members.filter((m) => m.channelId !== channel.id);
      }
    },
    findMany: async ({ where }: any) =>
      this.communities
        .filter((c) => {
          if (where.id) return c.id === where.id;
          if (where.members) return this.cMembers.some((m) => m.communityId === c.id && m.userId === where.members.some.userId);
          if (where.OR) {
            const t = (where.OR[0].name.contains as string).toLowerCase();
            return [c.name, c.clubName, c.city].some((v: string) => v.toLowerCase().includes(t));
          }
          return true;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((c) => ({ ...c, channel: this.channelOf(c.id), _count: { members: this.cMembers.filter((m) => m.communityId === c.id).length } })),
  };
  private channelOf(communityId: string) {
    const ch = this.channels.find((c) => c.communityId === communityId);
    return ch ? { id: ch.id } : null;
  }

  communityMember = {
    findUnique: async ({ where }: any) =>
      this.cMembers.find((m) => m.communityId === where.communityId_userId.communityId && m.userId === where.communityId_userId.userId) ?? null,
    findMany: async ({ where }: any) =>
      where.userId
        ? this.cMembers.filter((m) => m.userId === where.userId && where.communityId.in.includes(m.communityId))
        : this.cMembers.filter((m) => m.communityId === where.communityId).map((m) => ({ ...m, user: this.users.find((u) => u.id === m.userId) })),
    createMany: async ({ data }: any) => {
      for (const d of data) if (!this.cMembers.some((m) => m.communityId === d.communityId && m.userId === d.userId)) this.cMembers.push({ role: 'MEMBER', joinedAt: new Date(), ...d });
    },
    deleteMany: async ({ where }: any) => {
      this.cMembers = this.cMembers.filter((m) => !(m.communityId === where.communityId && m.userId === where.userId));
    },
  };

  constructor() {
    super();
    const members = this.chatMember as any;
    members.deleteMany = async ({ where }: any) => {
      this.members = this.members.filter((m) => !(m.channelId === where.channelId && m.userId === where.userId));
    };
    (this.chatChannel as any).update = async ({ where, data }: any) => {
      const ch = this.channels.find((c) => c.communityId === where.communityId);
      return Object.assign(ch, data);
    };
  }

  communityJoinRequest = {
    findUnique: async ({ where }: any) => {
      const r = where.id ? this.requests.find((x) => x.id === where.id) : this.requests.find((x) => x.communityId === where.communityId_userId.communityId && x.userId === where.communityId_userId.userId);
      if (!r) return null;
      const community = this.communities.find((c) => c.id === r.communityId);
      return { ...r, community: { ownerId: community.ownerId, channel: this.channelOf(community.id) } };
    },
    findMany: async ({ where }: any) =>
      this.requests
        .filter((r) => (where.userId ? r.userId === where.userId && where.communityId.in.includes(r.communityId) : r.communityId === where.communityId && r.status === where.status))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((r) => ({ ...r, user: this.users.find((u) => u.id === r.userId) })),
    create: async ({ data }: any) => {
      const r = { id: randomUUID(), status: 'PENDING', note: null, decidedAt: null, createdAt: new Date(), ...data };
      this.requests.push(r);
      return r;
    },
    update: async ({ where, data }: any) => Object.assign(this.requests.find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }: any) => {
      const hits = this.requests.filter((r) => r.id === where.id && r.status === where.status);
      for (const r of hits) Object.assign(r, data);
      return { count: hits.length };
    },
    deleteMany: async ({ where }: any) => {
      this.requests = this.requests.filter((r) => !(r.communityId === where.communityId && r.userId === where.userId));
    },
    groupBy: async ({ where }: any) => {
      const counts = new Map<string, number>();
      for (const r of this.requests) if (where.communityId.in.includes(r.communityId) && r.status === where.status) counts.set(r.communityId, (counts.get(r.communityId) ?? 0) + 1);
      return [...counts].map(([communityId, n]) => ({ communityId, _count: { _all: n } }));
    },
  };
}
