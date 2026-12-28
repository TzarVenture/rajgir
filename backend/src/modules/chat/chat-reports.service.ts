import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ChatReportAction, ChatReportStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ChatGateway } from './chat.gateway';
import type { ResolveChatReportDto } from './dto/chat-report.dto';

export interface ChatReportActor {
  id: string;
  email: string | null;
  role: Role;
}

const personSelect = { select: { id: true, firstName: true, lastName: true, role: true } } as const;
const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();

/** Staff moderation of reported chats (ORGANIZER and SUPER_ADMIN only; the role check is on the controller). */
@Injectable()
export class ChatReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async list(status: ChatReportStatus | undefined, page = 1, limit = 15) {
    const take = Math.min(Math.max(limit, 1), 50);
    const where: Prisma.ChatReportWhereInput = status ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.chatReport.count({ where }),
      this.prisma.chatReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (Math.max(page, 1) - 1) * take,
        take,
        include: { reporter: personSelect, reportedUser: personSelect, resolvedBy: personSelect },
      }),
    ]);
    return {
      total,
      page: Math.max(page, 1),
      totalPages: Math.max(Math.ceil(total / take), 1),
      reports: rows.map((r) => ({
        id: r.id,
        reporter: { id: r.reporter.id, name: name(r.reporter), role: r.reporter.role },
        reportedUser: { id: r.reportedUser.id, name: name(r.reportedUser), role: r.reportedUser.role },
        channelId: r.channelId,
        reason: r.reason,
        description: r.description,
        evidence: r.evidence,
        status: r.status,
        actionTaken: r.actionTaken,
        adminNotes: r.adminNotes,
        resolvedBy: r.resolvedBy ? name(r.resolvedBy) : null,
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async resolve(actor: ChatReportActor, id: string, dto: ResolveChatReportDto) {
    const report = await this.prisma.chatReport.findUnique({ where: { id }, include: { reportedUser: { select: { id: true, role: true, status: true, email: true, firstName: true, lastName: true } } } });
    if (!report) throw new NotFoundException('Report not found.');

    // Dismissing never acts on anyone; an account can only be suspended with a final decision.
    const action = dto.status === ChatReportStatus.DISMISSED ? ChatReportAction.NONE : (dto.actionTaken ?? ChatReportAction.NONE);
    if (action !== ChatReportAction.NONE && dto.status !== ChatReportStatus.RESOLVED) {
      throw new BadRequestException('Choose "Action taken" to apply an action to the account.');
    }
    if (action === ChatReportAction.USER_SUSPENDED) {
      if (report.reportedUser.role === Role.SUPER_ADMIN) throw new BadRequestException('A super admin account cannot be suspended here.');
      if (report.reportedUser.id === actor.id) throw new BadRequestException('You cannot suspend your own account.');
    }

    const resolved = dto.status !== ChatReportStatus.UNDER_REVIEW;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (action === ChatReportAction.USER_SUSPENDED && report.reportedUser.status !== 'SUSPENDED') {
        await tx.user.update({ where: { id: report.reportedUserId }, data: { status: 'SUSPENDED' } });
      }
      await tx.auditLog.create({
        data: {
          actorEmail: actor.email ?? 'unknown',
          actorRole: actor.role,
          action: action === ChatReportAction.USER_SUSPENDED ? 'CHAT_REPORT_SUSPEND' : 'CHAT_REPORT_REVIEW',
          targetType: 'CHAT_REPORT',
          targetId: id,
          summary: `Chat report on ${name(report.reportedUser)} marked ${dto.status}${action !== ChatReportAction.NONE ? ` (${action})` : ''}`.slice(0, 400),
        },
      });
      return tx.chatReport.update({
        where: { id },
        data: {
          status: dto.status,
          actionTaken: action,
          adminNotes: dto.adminNotes?.trim() || null,
          resolvedById: resolved ? actor.id : null,
          resolvedAt: resolved ? new Date() : null,
        },
        select: { id: true, status: true, actionTaken: true },
      });
    });

    // A suspended person is cut off from chat straight away (their next request is refused too).
    if (action === ChatReportAction.USER_SUSPENDED) this.gateway.kick(report.reportedUserId);

    // The reported person only hears about an outcome that affects them, in fixed wording.
    // Moderator notes are internal; the one exception is a WARNING, whose note is the warning
    // itself. "Under review" and "dismissed" stay silent so the reported person is not tipped
    // off about, or able to retaliate against, the reporter.
    const toReported =
      action === ChatReportAction.USER_SUSPENDED
        ? {
            title: 'Account suspended by moderation',
            message: 'Your account was suspended following a chat moderation review. Contact support if you think this is a mistake.',
          }
        : action === ChatReportAction.WARNING
          ? {
              title: 'Moderation warning from Rajgir Marathon',
              message:
                dto.adminNotes?.trim() ||
                'A moderator reviewed your chat messages and issued a warning. Please follow the community guidelines.',
            }
          : null;

    await Promise.all([
      toReported
        ? this.notifications.notifyUser({ userId: report.reportedUserId, category: 'SYSTEM', ...toReported, href: null })
        : null,
      this.notifications.notifyUser({
        userId: report.reporterId,
        category: 'SYSTEM',
        title: 'Chat report update',
        message: `Your chat report on ${name(report.reportedUser)} has been marked ${dto.status.replace(/_/g, ' ').toLowerCase()}.`,
        href: null,
      }),
    ]);

    return updated;
  }

  async deleteMessage(actor: ChatReportActor, messageId: string) {
    const message = await this.prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Chat message not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.chatMessage.delete({ where: { id: messageId } });
      await tx.auditLog.create({
        data: {
          actorEmail: actor.email ?? 'unknown',
          actorRole: actor.role,
          action: 'CHAT_MESSAGE_DELETED',
          targetType: 'CHAT_MESSAGE',
          targetId: messageId,
          summary: `Deleted chat message in channel ${message.channelId}`.slice(0, 400),
        },
      });
    });
    return { deleted: true };
  }
}
