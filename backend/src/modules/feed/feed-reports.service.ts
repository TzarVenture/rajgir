import { Injectable, NotFoundException } from '@nestjs/common';
import { FeedReportStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type ContentActor, auditContent } from '../content/content-audit';
import { NotificationsService } from '../notifications/notifications.service';
import { publicFileUrl } from '../storage/public-url';
import { displayName } from '../users/users.service';
import { AUTHOR_SELECT, authorView } from './feed-view';

const PAGE = 15;

/** Staff review of reported posts (SUPER_ADMIN only; the role check is on the controller). */
@Injectable()
export class FeedReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(status: FeedReportStatus | undefined, page = 1) {
    const where: Prisma.FeedReportWhereInput = status ? { status } : {};
    const [total, pending, rows] = await Promise.all([
      this.prisma.feedReport.count({ where }),
      this.prisma.feedReport.count({ where: { status: 'PENDING' } }),
      this.prisma.feedReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
        include: {
          reporter: { select: { firstName: true, lastName: true } },
          resolvedBy: { select: { firstName: true, lastName: true } },
          post: {
            include: {
              author: { select: AUTHOR_SELECT },
              media: { orderBy: { sortOrder: 'asc' } },
              _count: { select: { reports: true } },
            },
          },
        },
      }),
    ]);
    return {
      total,
      pending,
      page,
      totalPages: Math.max(Math.ceil(total / PAGE), 1),
      reports: rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporter: displayName(r.reporter),
        resolvedBy: r.resolvedBy ? displayName(r.resolvedBy) : null,
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        post: {
          id: r.post.id,
          body: r.post.body,
          status: r.post.status,
          author: authorView(r.post.author),
          media: r.post.media.map((m) => ({ id: m.id, kind: m.kind, url: publicFileUrl(m.key) })),
          hasVideoLink: !!r.post.videoEmbedId,
          reportCount: r.post._count.reports,
        },
      })),
    };
  }

  /** The decision is about the post, so it settles every open report on it. */
  async resolve(actor: ContentActor, reportId: string, action: 'REMOVE' | 'DISMISS') {
    const report = await this.prisma.feedReport.findUnique({ where: { id: reportId }, include: { post: { select: { id: true, authorId: true, status: true } } } });
    if (!report) throw new NotFoundException('Report not found.');
    const remove = action === 'REMOVE';
    const decision = { status: remove ? ('REMOVED' as const) : ('DISMISSED' as const), resolvedById: actor.id, resolvedAt: new Date() };

    await this.prisma.$transaction(async (tx) => {
      if (remove) await tx.feedPost.update({ where: { id: report.postId }, data: { status: 'REMOVED' } });
      // "Keep" never re-labels a post that was already taken down.
      else if (report.post.status === 'REMOVED') return;
      await tx.feedReport.updateMany({ where: { postId: report.postId, status: 'PENDING' }, data: decision });
    });
    await auditContent(this.prisma, actor, remove ? 'FEED_POST_REMOVED' : 'FEED_REPORT_DISMISSED', 'FEED_POST', remove ? 'Removed a reported feed post' : 'Kept a reported feed post', report.postId);

    if (remove && report.post.status !== 'REMOVED') {
      await this.notifications.notifyUser({
        userId: report.post.authorId,
        category: 'SYSTEM',
        title: 'Your post was removed',
        message: 'A moderator removed one of your feed posts after it was reported. Contact support if you think this is a mistake.',
        href: null,
      });
    }
    return { resolved: true };
  }
}
