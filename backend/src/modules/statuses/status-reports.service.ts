import { Injectable, NotFoundException } from '@nestjs/common';
import { FeedReportStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type ContentActor, auditContent } from '../content/content-audit';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { displayName } from '../users/users.service';
import { MAX_LINK_SECONDS } from './statuses.rules';

const PAGE = 15;

/** Staff review of reported statuses (SUPER_ADMIN only; the role check is on the controller). */
@Injectable()
export class StatusReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(status: FeedReportStatus | undefined, page = 1) {
    const where: Prisma.RunnerStatusReportWhereInput = status ? { status } : {};
    const [total, pending, rows] = await Promise.all([
      this.prisma.runnerStatusReport.count({ where }),
      this.prisma.runnerStatusReport.count({ where: { status: 'PENDING' } }),
      this.prisma.runnerStatusReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
        include: {
          reporter: { select: { firstName: true, lastName: true } },
          resolvedBy: { select: { firstName: true, lastName: true } },
          statusPost: { include: { author: { select: { id: true, firstName: true, lastName: true } }, _count: { select: { reports: true } } } },
        },
      }),
    ]);
    return {
      total,
      pending,
      page,
      totalPages: Math.max(Math.ceil(total / PAGE), 1),
      reports: await Promise.all(
        rows.map(async (r) => ({
          id: r.id,
          reason: r.reason,
          details: r.details,
          status: r.status,
          reporter: displayName(r.reporter),
          resolvedBy: r.resolvedBy ? displayName(r.resolvedBy) : null,
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
          post: {
            id: r.statusPost.id,
            kind: r.statusPost.kind,
            body: r.statusPost.body,
            state: r.statusPost.state,
            expiresAt: r.statusPost.expiresAt.toISOString(),
            author: { id: r.statusPost.author.id, name: displayName(r.statusPost.author) || 'Runner' },
            // Staff may look at it after it expired, so this link is not tied to the expiry.
            mediaUrl: r.statusPost.mediaKey ? await this.storage.signedUrl(r.statusPost.mediaKey, MAX_LINK_SECONDS).catch(() => null) : null,
            reportCount: r.statusPost._count.reports,
          },
        })),
      ),
    };
  }

  /** The decision is about the status, so it settles every open report on it. */
  async resolve(actor: ContentActor, reportId: string, action: 'REMOVE' | 'DISMISS') {
    const report = await this.prisma.runnerStatusReport.findUnique({ where: { id: reportId }, include: { statusPost: { select: { id: true, authorId: true, state: true } } } });
    if (!report) throw new NotFoundException('Report not found.');
    const remove = action === 'REMOVE';
    const { id: statusId, authorId, state } = report.statusPost;

    await this.prisma.$transaction(async (tx) => {
      if (remove) await tx.runnerStatus.update({ where: { id: statusId }, data: { state: 'REMOVED' } });
      // "Keep" never re-labels a status that was already taken down.
      else if (state === 'REMOVED') return;
      await tx.runnerStatusReport.updateMany({
        where: { statusId, status: 'PENDING' },
        data: { status: remove ? 'REMOVED' : 'DISMISSED', resolvedById: actor.id, resolvedAt: new Date() },
      });
    });
    await auditContent(this.prisma, actor, remove ? 'STATUS_REMOVED' : 'STATUS_REPORT_DISMISSED', 'RUNNER_STATUS', remove ? 'Removed a reported runner status' : 'Kept a reported runner status', statusId);

    if (remove && state === 'VISIBLE') {
      await this.notifications.notifyUser({
        userId: authorId,
        category: 'SYSTEM',
        title: 'Your status was removed',
        message: 'A moderator removed one of your statuses after it was reported. Contact support if you think this is a mistake.',
        href: null,
      });
    }
    return { resolved: true };
  }
}
