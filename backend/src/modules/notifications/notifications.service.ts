import { Injectable, Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type NotificationCategory = 'RACE' | 'PAYMENT' | 'CHAT' | 'APPROVAL' | 'SYSTEM';

const ROLE_PATH_SEGMENT: Partial<Record<Role, string>> = {
  RUNNER: 'runner',
  VOLUNTEER: 'volunteer',
  INFLUENCER: 'influencer',
  TEAM_CAPTAIN: 'team',
  CORPORATE_MANAGER: 'corporate',
  SCHOOL_COORDINATOR: 'school',
  SPONSOR: 'sponsor',
  VENDOR: 'vendor',
  TOURISM_PARTNER: 'tourism',
};

export function supportHrefForRole(role?: Role | string | null): string {
  const segment = role ? ROLE_PATH_SEGMENT[role as Role] : undefined;
  return segment ? `/dashboard/${segment}/support` : '/dashboard';
}

export interface NotifyUserInput {
  userId: string;
  category?: NotificationCategory;
  title: string;
  message: string;
  href?: string | null;
}

export interface NotifyAdminsInput {
  category?: NotificationCategory;
  title: string;
  message: string;
  href?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Creates a notification for a single user. Never throws so core flows stay resilient. */
  async notifyUser(input: NotifyUserInput) {
    try {
      return await this.prisma.notification.create({
        data: {
          userId: input.userId,
          category: input.category ?? 'SYSTEM',
          title: input.title.slice(0, 180),
          message: input.message,
          href: input.href ?? null,
          isAdminFeed: false,
        },
      });
    } catch (err) {
      this.logger.warn(`Failed to create user notification for ${input.userId}: ${(err as Error).message}`);
      return null;
    }
  }

  /** Bulk-creates notifications for a deduplicated list of user IDs (e.g. admin broadcasts). */
  async notifyUsers(input: {
    userIds: string[];
    category?: NotificationCategory;
    title: string;
    message: string;
    href?: string | null;
  }) {
    const uniqueIds = Array.from(new Set(input.userIds.filter(Boolean)));
    if (uniqueIds.length === 0) return { count: 0 };
    try {
      return await this.prisma.notification.createMany({
        data: uniqueIds.map((userId) => ({
          userId,
          category: input.category ?? 'SYSTEM',
          title: input.title.slice(0, 180),
          message: input.message,
          href: input.href ?? null,
          isAdminFeed: false,
        })),
      });
    } catch (err) {
      this.logger.warn(`Failed to bulk-create notifications: ${(err as Error).message}`);
      return { count: 0 };
    }
  }

  /** Creates a platform-level notification for every active Super Admin / Organizer. */
  async notifyAdmins(input: NotifyAdminsInput) {
    try {
      const admins = await this.prisma.user.findMany({
        where: { role: { in: [Role.SUPER_ADMIN, Role.ORGANIZER] } },
        select: { id: true },
      });
      if (admins.length === 0) return { count: 0 };

      return await this.prisma.notification.createMany({
        data: admins.map((a) => ({
          userId: a.id,
          category: input.category ?? 'SYSTEM',
          title: input.title.slice(0, 180),
          message: input.message,
          href: input.href ?? null,
          isAdminFeed: true,
        })),
      });
    } catch (err) {
      this.logger.warn(`Failed to create admin feed notification: ${(err as Error).message}`);
      return null;
    }
  }

  async listMine(userId: string, opts?: { category?: string; limit?: number }) {
    const take = Math.min(Math.max(opts?.limit ?? 30, 1), 100);
    const cat = opts?.category && opts.category !== 'ALL' ? opts.category.toUpperCase() : undefined;

    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(cat ? { category: cat } : {}) },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
    ]);

    return { items, unreadCount };
  }

  async markRead(userId: string, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }

  async listAdminFeed(userId: string, opts?: { limit?: number }) {
    const take = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, isAdminFeed: true },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.notification.count({
        where: { userId, isAdminFeed: true, isRead: false },
      }),
    ]);

    return { items, unreadCount };
  }

  async markAdminFeedReadAll(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isAdminFeed: true, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }
}
