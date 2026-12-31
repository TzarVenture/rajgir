import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const DRAFT_AGE_DAYS = 7;
const REMINDER_COOLDOWN_DAYS = 7;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 60 * 1000;
const REMINDER_TITLE_PREFIX = 'Reminder: ';

function racesHrefForRole(role: Role | null): string {
  if (role === Role.SCHOOL_COORDINATOR) return '/dashboard/school/races';
  if (role === Role.CORPORATE_MANAGER) return '/dashboard/corporate/races';
  return '/dashboard/team/races';
}

/**
 * Periodically reminds Team / School / Corporate organisers about roster runners who have been
 * sitting in RunnerDraft (no race selected / unpaid) for 7+ days. Never deletes drafts automatically.
 * Deduplicates per organiser with a 7-day cooldown so there is no notification spam.
 */
@Injectable()
export class DraftRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DraftRemindersService.name);
  private startupTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  onModuleInit() {
    this.startupTimer = setTimeout(() => {
      void this.sendDueReminders();
    }, STARTUP_DELAY_MS);
    this.startupTimer.unref?.();

    this.intervalTimer = setInterval(() => {
      void this.sendDueReminders();
    }, CHECK_INTERVAL_MS);
    this.intervalTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.intervalTimer) clearTimeout(this.intervalTimer);
  }

  async sendDueReminders(now = new Date()): Promise<number> {
    if (this.running || !this.notifications) return 0;
    this.running = true;
    try {
      const olderThan = new Date(now.getTime() - DRAFT_AGE_DAYS * 86_400_000);
      const cooldownSince = new Date(now.getTime() - REMINDER_COOLDOWN_DAYS * 86_400_000);

      const drafts = await this.prisma.runnerDraft.findMany({
        where: {
          createdAt: { lte: olderThan },
          user: {
            registeredByUserId: { not: null },
            role: Role.RUNNER,
            runnerRegistrations: { none: {} },
          },
        },
        select: {
          id: true,
          user: { select: { registeredByUserId: true } },
        },
      });

      const countsByOrg = new Map<string, number>();
      for (const d of drafts) {
        const orgId = d.user.registeredByUserId;
        if (!orgId) continue;
        countsByOrg.set(orgId, (countsByOrg.get(orgId) ?? 0) + 1);
      }
      if (countsByOrg.size === 0) return 0;

      const orgIds = Array.from(countsByOrg.keys());
      const [orgs, recentNotices] = await Promise.all([
        this.prisma.user.findMany({
          where: { id: { in: orgIds }, status: 'ACTIVE' },
          select: { id: true, role: true },
        }),
        this.prisma.notification.findMany({
          where: {
            userId: { in: orgIds },
            category: 'SYSTEM',
            title: { startsWith: REMINDER_TITLE_PREFIX },
            createdAt: { gte: cooldownSince },
          },
          select: { userId: true },
        }),
      ]);

      const recentlyNotified = new Set(recentNotices.map((n) => n.userId));
      let sent = 0;

      for (const org of orgs) {
        if (recentlyNotified.has(org.id)) continue;
        const count = countsByOrg.get(org.id) ?? 0;
        if (count === 0) continue;

        await this.notifications.notifyUser({
          userId: org.id,
          category: 'SYSTEM',
          title: `${REMINDER_TITLE_PREFIX}${count} runner${count === 1 ? '' : 's'} not entered in a race yet`,
          message: `You have ${count} roster runner${count === 1 ? '' : 's'} waiting for race selection and payment for over ${DRAFT_AGE_DAYS} days. Open Races & Payments to choose race categories and issue bibs.`,
          href: racesHrefForRole(org.role),
        });
        sent += 1;
      }

      if (sent > 0) this.logger.log(`Sent unpaid draft runner reminders to ${sent} organisation(s).`);
      return sent;
    } catch (err) {
      this.logger.warn(`Draft reminder check failed: ${(err as Error).message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
