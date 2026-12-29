import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';

/** In-memory stand-in for just the Prisma calls ChatService makes. */
export class FakeChatPrisma {
  users: { id: string; firstName: string; lastName: string; role: any; status: any }[] = [];
  channels: any[] = [];
  members: { channelId: string; userId: string; lastReadAt: Date; clearedAt?: Date | null }[] = [];
  reports: any[] = [];
  messages: any[] = [];
  blocks: { blockerId: string; blockedId: string }[] = [];
  follows: { followerId: string; followingId: string }[] = [];

  addUser(firstName: string, role: any = 'RUNNER', status: any = 'ACTIVE') {
    const u = { id: randomUUID(), firstName, lastName: 'Test', role, status };
    this.users.push(u);
    return u;
  }
  addChannel(over: any) {
    const c = { id: randomUUID(), slug: over.name, description: null, kind: 'PUBLIC', allowedRoles: [], staffOnlyPost: false, isArchived: false, dmKey: null, sortOrder: 0, ...over };
    this.channels.push(c);
    return c;
  }

  user = {
    findUnique: async ({ where }: any) => this.users.find((u) => u.id === where.id) ?? null,
    findMany: async ({ where }: any) => this.users.filter((u) => u.id !== where.id.not && (where.status?.in ?? ['ACTIVE']).includes(u.status)).slice(0, 10),
  };
  chatChannel = {
    findMany: async ({ where }: any) =>
      this.channels.filter(
        (c) =>
          where.kind.in.includes(c.kind) &&
          !c.isArchived &&
          (!where.members || this.members.some((m) => m.channelId === c.id && m.userId === where.members.some.userId)),
      ),
    findUnique: async ({ where }: any) => this.channels.find((c) => (where.id ? c.id === where.id : c.dmKey === where.dmKey)) ?? null,
    create: async ({ data }: any) => {
      if (this.channels.some((c) => c.dmKey && c.dmKey === data.dmKey)) {
        throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 't' });
      }
      const { members, ...rest } = data;
      const c = this.addChannel(rest);
      for (const m of members?.create ?? []) this.members.push({ channelId: c.id, userId: m.userId, lastReadAt: new Date(), clearedAt: null });
      return c;
    },
  };
  chatMember = {
    findUnique: async ({ where }: any) => this.members.find((m) => m.channelId === where.channelId_userId.channelId && m.userId === where.channelId_userId.userId) ?? null,
    findMany: async ({ where }: any) =>
      this.members
        .filter((m) => (where.userId?.not ? m.userId !== where.userId.not : where.userId ? m.userId === where.userId : true))
        .filter((m) => (where.channelId?.in ? where.channelId.in.includes(m.channelId) : where.channelId ? m.channelId === where.channelId : true))
        // "my direct chats": { channel: { kind: 'DIRECT', members: { some: { userId } } } }
        .filter((m) => {
          if (!where.channel) return true;
          const c = this.channels.find((x) => x.id === m.channelId);
          return c?.kind === where.channel.kind && this.members.some((o) => o.channelId === m.channelId && o.userId === where.channel.members.some.userId);
        })
        .map((m) => ({ ...m, user: this.users.find((u) => u.id === m.userId) })),
    findFirst: async ({ where }: any) =>
      this.members.find((m) => m.channelId === where.channelId && (where.userId?.not ? m.userId !== where.userId.not : true)) ?? null,
    update: async ({ where, data }: any) => {
      const found = this.members.find((m) => m.channelId === where.channelId_userId.channelId && m.userId === where.channelId_userId.userId);
      if (!found) throw new Error('no member');
      return Object.assign(found, data);
    },
    upsert: async ({ where, create, update }: any) => {
      const found = this.members.find((m) => m.channelId === where.channelId_userId.channelId && m.userId === where.channelId_userId.userId);
      if (found) Object.assign(found, update);
      else this.members.push({ ...create });
    },
    createMany: async ({ data }: any) => {
      for (const d of data) {
        if (!this.members.some((m) => m.channelId === d.channelId && m.userId === d.userId)) this.members.push({ channelId: d.channelId, userId: d.userId, lastReadAt: new Date(), clearedAt: null });
      }
    },
    groupBy: async ({ where }: any) => {
      const counts = new Map<string, number>();
      for (const m of this.members) if (where.channelId.in.includes(m.channelId)) counts.set(m.channelId, (counts.get(m.channelId) ?? 0) + 1);
      return [...counts].map(([channelId, n]) => ({ channelId, _count: { _all: n } }));
    },
  };
  chatMessage = {
    count: async ({ where }: any) => this.messages.filter((m) => m.channelId === where.channelId && !m.deletedAt && m.createdAt > where.createdAt.gt && m.senderId !== where.NOT.senderId).length,
    findFirst: async ({ where }: any) => this.messages.find((m) => m.id === where.id && m.channelId === where.channelId) ?? null,
    findMany: async ({ where, take }: any) =>
      this.messages
        .filter((m) => m.channelId === where.channelId && (!where.createdAt?.lt || m.createdAt < where.createdAt.lt) && (!where.createdAt?.gt || m.createdAt > where.createdAt.gt))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, take)
        .map((m) => this.withRelations(m)),
    findUnique: async ({ where }: any) => this.messages.find((m) => m.id === where.id) ?? null,
    create: async ({ data }: any) => {
      const m = { id: randomUUID(), createdAt: new Date(), deletedAt: null, replyToId: null, ...data };
      this.messages.push(m);
      return this.withRelations(m);
    },
    update: async ({ where, data }: any) => Object.assign(this.messages.find((m) => m.id === where.id), data),
  };
  /** Attaches the sender and the quoted message the way the real select does. */
  private withRelations(m: any) {
    const quoted = m.replyToId ? this.messages.find((x) => x.id === m.replyToId) : null;
    return {
      ...m,
      sender: this.users.find((u) => u.id === m.senderId) ?? null,
      replyTo: quoted ? { id: quoted.id, body: quoted.body, deletedAt: quoted.deletedAt, sender: this.users.find((u) => u.id === quoted.senderId) ?? null } : null,
    };
  }

  /** The unread-count query: values are [userId, ...channelIds, userId] (see ChatService.unreadByChannel). */
  $queryRaw = async (sql: { values: unknown[]; sql?: string }) => {
    if (String(sql.sql ?? '').includes('DISTINCT ON')) {
      // Newest visible message per chat: values are [userId, ...channelIds].
      const uid = sql.values[0] as string;
      const rows: any[] = [];
      for (const id of sql.values.slice(1) as string[]) {
        const member = this.members.find((m) => m.channelId === id && m.userId === uid);
        if (!member) continue;
        const newest = this.messages
          .filter((m) => m.channelId === id && (!member.clearedAt || m.createdAt > member.clearedAt))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
        if (newest) rows.push({ channel_id: id, body: newest.body, created_at: newest.createdAt, sender_id: newest.senderId, deleted_at: newest.deletedAt });
      }
      return rows;
    }
    const userId = sql.values[0] as string;
    const channelIds = sql.values.slice(1, -1) as string[];
    const rows: { channel_id: string; n: number }[] = [];
    for (const id of channelIds) {
      const member = this.members.find((m) => m.channelId === id && m.userId === userId);
      if (!member) continue;
      const since = Math.max(member.lastReadAt.getTime(), member.clearedAt?.getTime() ?? 0);
      const n = this.messages.filter((m) => m.channelId === id && !m.deletedAt && m.senderId !== userId && m.createdAt.getTime() > since).length;
      if (n > 0) rows.push({ channel_id: id, n });
    }
    return rows;
  };

  runnerFollow = {
    deleteMany: async ({ where }: any) => {
      this.follows = this.follows.filter((f) => !where.OR.some((o: any) => o.followerId === f.followerId && o.followingId === f.followingId));
    },
  };
  $transaction = async (calls: any): Promise<any> => Promise.all(calls);

  chatReport = {
    findFirst: async ({ where }: any) =>
      this.reports.find((r) => r.reporterId === where.reporterId && r.reportedUserId === where.reportedUserId && where.status.in.includes(r.status)) ?? null,
    create: async ({ data }: any) => {
      const r = { id: randomUUID(), status: 'PENDING', actionTaken: 'NONE', ...data };
      this.reports.push(r);
      return r;
    },
  };

  chatBlock = {
    findMany: async ({ where }: any) =>
      where.blockerId
        ? this.blocks.filter((b) => b.blockerId === where.blockerId).map((b) => ({ ...b, blocked: this.users.find((u) => u.id === b.blockedId) }))
        : this.blocks.filter((b) => where.OR.some((o: any) => (o.blockerId && o.blockerId === b.blockerId) || (o.blockedId && o.blockedId === b.blockedId))),
    findFirst: async ({ where }: any) => this.blocks.find((b) => where.OR.some((o: any) => o.blockerId === b.blockerId && o.blockedId === b.blockedId)) ?? null,
    upsert: async ({ create }: any) => {
      if (!this.blocks.some((b) => b.blockerId === create.blockerId && b.blockedId === create.blockedId)) this.blocks.push(create);
    },
    deleteMany: async ({ where }: any) => {
      this.blocks = this.blocks.filter((b) => !(b.blockerId === where.blockerId && b.blockedId === where.blockedId));
    },
  };
}

