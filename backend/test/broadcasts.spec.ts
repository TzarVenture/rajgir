import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../src/prisma/prisma.service';
import { AdminService } from '../src/modules/admin/admin.service';
import { CreateNotificationDto } from '../src/modules/admin/dto/admin.dto';
import { FakeNotifications } from './support/notificationsFake';

interface Campaign {
  id: string;
  title: string;
  channel: string;
  audience: string;
  message: string;
  recipientCount: number;
  status: string;
  sentAt: Date | null;
}

/** Only the Prisma calls the broadcast flow makes. */
class FakeBroadcastPrisma {
  users: Array<{ id: string; status: string }> = [];
  campaigns: Campaign[] = [];
  audits: unknown[] = [];

  user = {
    findMany: async ({ where }: { where?: { id?: { in: string[] }; status?: { not: string } } } = {}) =>
      this.users
        .filter((u) => (!where?.id || where.id.in.includes(u.id)) && (!where?.status || u.status !== where.status.not))
        .map((u) => ({ id: u.id })),
  };

  notificationCampaign = {
    create: async ({ data }: { data: Omit<Campaign, 'id'> }) => {
      const row = { id: randomUUID(), ...data };
      this.campaigns.push(row);
      return row;
    },
    findUnique: async ({ where }: { where: { id: string } }) => this.campaigns.find((c) => c.id === where.id) ?? null,
    updateMany: async ({ where, data }: { where: { id: string; status: { in: string[] } }; data: Partial<Campaign> }) => {
      const hit = this.campaigns.filter((c) => c.id === where.id && where.status.in.includes(c.status));
      hit.forEach((c) => Object.assign(c, data));
      return { count: hit.length };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Campaign> }) => {
      const c = this.campaigns.find((x) => x.id === where.id)!;
      Object.assign(c, data);
      return c;
    },
  };

  auditLog = {
    create: async ({ data }: { data: unknown }) => {
      this.audits.push(data);
      return data;
    },
  };
}

const actor = { id: 'admin-1', email: 'admin@example.com', role: 'SUPER_ADMIN' } as never;
const dto = (extra: Partial<CreateNotificationDto> = {}) =>
  ({ title: 'Kit collection opens', channel: 'IN_APP', audience: 'ALL_USERS', message: 'Bring your ID.', sendNow: true, ...extra }) as CreateNotificationDto;

function setup() {
  const prisma = new FakeBroadcastPrisma();
  prisma.users.push({ id: 'u1', status: 'ACTIVE' }, { id: 'u2', status: 'PENDING_APPROVAL' }, { id: 'u3', status: 'SUSPENDED' });
  const notifications = new FakeNotifications();
  const service = new AdminService(prisma as unknown as PrismaService, undefined, undefined, notifications.asService());
  return { prisma, notifications, service };
}

describe('admin in-app broadcasts', () => {
  it('only accepts the in-app channel for now', async () => {
    const errors = await validate(plainToInstance(CreateNotificationDto, { ...dto(), channel: 'EMAIL' }));
    assert.ok(errors.some((e) => e.property === 'channel'));
    assert.equal((await validate(plainToInstance(CreateNotificationDto, dto()))).length, 0);
  });

  it('sends now to everyone in the audience except suspended accounts, and marks it SENT', async () => {
    const { prisma, notifications, service } = setup();
    const sent = await service.createNotificationCampaign(dto(), actor);
    assert.equal(sent.status, 'SENT');
    assert.equal(sent.recipientCount, 2);
    assert.deepEqual(notifications.bulk.flatMap((b) => b.userIds).sort(), ['u1', 'u2']);
    assert.equal(prisma.campaigns.length, 1);
  });

  it('a broadcast can only be sent once', async () => {
    const { notifications, service } = setup();
    const sent = await service.createNotificationCampaign(dto(), actor);
    await assert.rejects(service.sendNotificationCampaign(sent.id, actor), ConflictException);
    assert.equal(notifications.bulk.length, 1);
  });

  it('a draft is not delivered until it is sent', async () => {
    const { notifications, service } = setup();
    const draft = await service.createNotificationCampaign(dto({ sendNow: false }), actor);
    assert.equal(draft.status, 'DRAFT');
    assert.equal(notifications.bulk.length, 0);
    const sent = await service.sendNotificationCampaign(draft.id, actor);
    assert.equal(sent.status, 'SENT');
  });

  it('goes back to draft when nothing could be delivered', async () => {
    const { prisma, notifications, service } = setup();
    notifications.notifyUsers = async () => ({ count: 0 });
    await assert.rejects(service.createNotificationCampaign(dto(), actor));
    assert.equal(prisma.campaigns[0].status, 'DRAFT');
  });
});
