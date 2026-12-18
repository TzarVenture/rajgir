import { randomUUID } from 'crypto';
import { FakeChatPrisma } from './chatFake';

/**
 * A tiny Prisma `where` evaluator for the community tables: equality, null, { not }, { in }, { contains, mode },
 * AND / OR, `members: { some: { userId } }` and `ground: { is: {...} }`. Enough for every query CommunitiesService makes.
 */
function matches(row: any, where: any, ctx: FakeCommunityPrisma): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]: [string, any]) => {
    if (key === 'AND') return (cond as any[]).every((w) => matches(row, w, ctx));
    if (key === 'OR') return (cond as any[]).some((w) => matches(row, w, ctx));
    if (key === 'members') return ctx.cMembers.some((m) => m.communityId === row.id && m.userId === cond.some.userId);
    if (key === 'ground') return ctx.grounds.some((g) => g.communityId === row.id && matches(g, cond.is, ctx));
    const value = row[key] ?? null;
    if (cond === null) return value === null;
    if (cond instanceof Date || typeof cond !== 'object') return value === cond;
    if ('in' in cond) return cond.in.includes(value);
    if ('not' in cond) return cond.not === null ? value !== null : value !== cond.not;
    if ('contains' in cond) return typeof value === 'string' && value.toLowerCase().includes(String(cond.contains).toLowerCase());
    return true;
  });
}

/** Chat fake plus the community tables CommunitiesService uses. */
export class FakeCommunityPrisma extends FakeChatPrisma {
  extra = new Map<string, { registeredByUserId?: string | null; teamName?: string; schoolName?: string; companyName?: string; profileStatus?: string }>();
  communities: any[] = [];
  cMembers: { communityId: string; userId: string; role: string; joinedAt: Date }[] = [];
  requests: any[] = [];
  audits: any[] = [];
  grounds: any[] = [];

  addCaptain(firstName: string, teamName = 'Rajgir Road Runners') {
    const u = this.addUser(firstName, 'TEAM_CAPTAIN');
    this.extra.set(u.id, { teamName });
    return u;
  }
  addSchool(firstName: string, schoolName = 'Nalanda Public School', profileStatus = 'approved') {
    const u = this.addUser(firstName, 'SCHOOL_COORDINATOR');
    this.extra.set(u.id, { schoolName, profileStatus });
    return u;
  }
  addCompany(firstName: string, companyName = 'Bihar Steel Ltd', profileStatus = 'approved') {
    const u = this.addUser(firstName, 'CORPORATE_MANAGER');
    this.extra.set(u.id, { companyName, profileStatus });
    return u;
  }
  addManaged(firstName: string, ownerId: string, status: any = 'ACTIVE') {
    const u = this.addUser(firstName, 'RUNNER', status);
    this.extra.set(u.id, { registeredByUserId: ownerId });
    return u;
  }

  private userWithExtra(u: any) {
    const x = this.extra.get(u.id);
    return {
      ...u,
      email: `${u.firstName.toLowerCase()}@example.com`,
      registeredByUserId: x?.registeredByUserId ?? null,
      teamProfile: x?.teamName ? { teamName: x.teamName } : null,
      schoolProfile: x?.schoolName ? { schoolName: x.schoolName, status: x.profileStatus } : null,
      corporateProfile: x?.companyName ? { companyName: x.companyName, status: x.profileStatus } : null,
    };
  }

  user = {
    findUnique: async ({ where }: any) => {
      const u = this.users.find((x) => x.id === where.id);
      return u ? this.userWithExtra(u) : null;
    },
    findMany: async ({ where }: any) =>
      this.users
        .map((u) => this.userWithExtra(u))
        .filter((u) => matches(u, where, this))
        .map((u) => ({ ...u, runnerRegistrations: [] })),
  };

  $transaction = async (fn: (tx: this) => Promise<any>) => fn(this);


  private card(c: any) {
    return {
      ...c,
      channel: this.channelOf(c.id),
      ground: this.groundOf(c.id),
      _count: { members: this.cMembers.filter((m) => m.communityId === c.id).length },
      owner: this.userWithExtra(this.users.find((u) => u.id === c.ownerId)),
    };
  }

  community = {
    findUnique: async ({ where }: any) => {
      const c = this.communities.find((x) => x.id === where.id);
      return c ? this.card(c) : null;
    },
    findFirst: async ({ where }: any) => {
      const c = this.communities.find((x) => matches(x, where, this));
      return c ? this.card(c) : null;
    },
    create: async ({ data }: any) => {
      const c = {
        id: randomUUID(), focus: null, createdAt: new Date(), visibility: 'PUBLIC', maxMembers: 100, adminsOnlyPost: false,
        limitAppealStatus: 'NONE', limitAppealRequested: null, limitAppealReason: null, limitAppealSubmittedAt: null, limitAppealDecidedAt: null,
        frozenAt: null, frozenReason: null, deletedAt: null,
        ...data,
      };
      this.communities.push(c);
      return c;
    },
    update: async ({ where, data }: any) => Object.assign(this.communities.find((c) => c.id === where.id), data),
    updateMany: async ({ where, data }: any) => {
      const hits = this.communities.filter((c) => matches(c, where, this));
      for (const c of hits) Object.assign(c, data);
      return { count: hits.length };
    },
    count: async ({ where }: any) => this.communities.filter((c) => matches(c, where, this)).length,
    findMany: async ({ where, skip = 0, take }: any) =>
      this.communities
        .filter((c) => matches(c, where, this))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(skip, take === undefined ? undefined : skip + take)
        .map((c) => this.card(c)),
  };
  private groundOf(communityId: string) {
    const g = this.grounds.find((x) => x.communityId === communityId);
    return g ? { id: g.id, name: g.name, area: g.area, mapUrl: g.mapUrl, schedule: g.schedule, meetingNote: g.meetingNote } : null;
  }

  /** One ground per community (community_id is unique), as in the database. */
  communityGround = {
    create: async ({ data }: any) => {
      if (this.grounds.some((g) => g.communityId === data.communityId)) throw new Error('Unique constraint failed on community_id');
      const g = { id: randomUUID(), createdAt: new Date(), ...data };
      this.grounds.push(g);
      return g;
    },
    upsert: async ({ where, create, update }: any) => {
      const g = this.grounds.find((x) => x.communityId === where.communityId);
      if (g) return Object.assign(g, update);
      return this.communityGround.create({ data: create });
    },
  };

  private channelOf(communityId: string) {
    const ch = this.channels.find((c) => c.communityId === communityId);
    return ch ? { id: ch.id } : null;
  }

  communityMember = {
    findUnique: async ({ where }: any) => {
      const m = this.cMembers.find((x) => x.communityId === where.communityId_userId.communityId && x.userId === where.communityId_userId.userId);
      return m ? { ...m, user: this.users.find((u) => u.id === m.userId) } : null;
    },
    update: async ({ where, data }: any) =>
      Object.assign(this.cMembers.find((m) => m.communityId === where.communityId_userId.communityId && m.userId === where.communityId_userId.userId), data),
    findMany: async ({ where, take }: any) =>
      this.cMembers
        .filter((m) => matches(m, where, this))
        .slice(0, take)
        .map((m) => ({ ...m, user: this.users.find((u) => u.id === m.userId) })),
    count: async ({ where }: any) => this.cMembers.filter((m) => matches(m, where, this)).length,
    createMany: async ({ data }: any) => {
      for (const d of data) if (!this.cMembers.some((m) => m.communityId === d.communityId && m.userId === d.userId)) this.cMembers.push({ role: 'MEMBER', joinedAt: new Date(), ...d });
    },
    deleteMany: async ({ where }: any) => {
      this.cMembers = this.cMembers.filter((m) => !matches(m, where, this));
    },
  };

  quotas: any[] = [];
  communityOwnerQuota = {
    findUnique: async ({ where }: any) => this.quotas.find((q) => q.userId === where.userId) ?? null,
    upsert: async ({ where, create }: any) => {
      let q = this.quotas.find((x) => x.userId === where.userId);
      if (!q) {
        q = {
          maxCommunities: 5, appealRequested: null, appealReason: null, appealStatus: 'NONE', appealSubmittedAt: null,
          appealDecidedAt: null, appealDecisionNote: null, ...create,
        };
        this.quotas.push(q);
      }
      return q;
    },
    updateMany: async ({ where, data }: any) => {
      const hits = this.quotas.filter((q) => matches(q, where, this));
      for (const q of hits) Object.assign(q, data);
      return { count: hits.length };
    },
    count: async ({ where }: any) => this.quotas.filter((q) => matches(q, where, this)).length,
    findMany: async ({ where }: any) =>
      this.quotas.filter((q) => matches(q, where, this)).map((q) => ({ ...q, user: this.userWithExtra(this.users.find((u) => u.id === q.userId)) })),
  };

  auditLog = {
    create: async ({ data }: any) => (this.audits.push(data), data),
  };

  constructor() {
    super();
    // Tagged-template calls are the community row lock (SELECT ... FOR UPDATE); the fake is single-threaded,
    // so it only reads the row. Prisma.sql objects go to the chat fake as before.
    const chatRaw = this.$queryRaw;
    (this as any).$queryRaw = async (first: any, ...values: any[]) => {
      if (!Array.isArray(first)) return chatRaw(first);
      const c = this.communities.find((x) => x.id === values[0]);
      return c ? [{ max_members: c.maxMembers, frozen_at: c.frozenAt, deleted_at: c.deletedAt }] : [];
    };
    const members = this.chatMember as any;
    members.deleteMany = async ({ where }: any) => {
      this.members = this.members.filter((m) => !(m.channelId === where.channelId && (where.userId === undefined || m.userId === where.userId)));
    };
    (this.chatChannel as any).update = async ({ where, data }: any) => {
      const ch = this.channels.find((c) => (where.id ? c.id === where.id : c.communityId === where.communityId));
      return Object.assign(ch, data);
    };
    const messages = this.chatMessage as any;
    const findFirst = messages.findFirst;
    messages.findFirst = async (args: any) =>
      args.where.senderId ? (this.messages.find((m) => m.channelId === args.where.channelId && m.senderId === args.where.senderId) ?? null) : findFirst(args);
  }

  communityJoinRequest = {
    findUnique: async ({ where }: any) => {
      const r = where.id ? this.requests.find((x) => x.id === where.id) : this.requests.find((x) => x.communityId === where.communityId_userId.communityId && x.userId === where.communityId_userId.userId);
      if (!r) return null;
      const community = this.communities.find((c) => c.id === r.communityId);
      return {
        ...r,
        user: this.users.find((u) => u.id === r.userId),
        community: { ownerId: community.ownerId, name: community.name, deletedAt: community.deletedAt, frozenAt: community.frozenAt, channel: this.channelOf(community.id) },
      };
    },
    findMany: async ({ where }: any) =>
      this.requests
        .filter((r) => matches(r, where, this))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((r) => ({ ...r, user: this.users.find((u) => u.id === r.userId) })),
    count: async ({ where }: any) => this.requests.filter((r) => matches(r, where, this)).length,
    create: async ({ data }: any) => {
      const r = { id: randomUUID(), status: 'PENDING', note: null, decidedAt: null, createdAt: new Date(), ...data };
      this.requests.push(r);
      return r;
    },
    update: async ({ where, data }: any) => Object.assign(this.requests.find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }: any) => {
      const hits = this.requests.filter((r) => matches(r, where, this));
      for (const r of hits) Object.assign(r, data);
      return { count: hits.length };
    },
    deleteMany: async ({ where }: any) => {
      this.requests = this.requests.filter((r) => !matches(r, where, this));
    },
    groupBy: async ({ where }: any) => {
      const counts = new Map<string, number>();
      for (const r of this.requests) if (matches(r, where, this)) counts.set(r.communityId, (counts.get(r.communityId) ?? 0) + 1);
      return [...counts].map(([communityId, n]) => ({ communityId, _count: { _all: n } }));
    },
  };
}
