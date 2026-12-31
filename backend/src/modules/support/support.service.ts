import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService, supportHrefForRole } from '../notifications/notifications.service';
import { expectedResolution } from '../../common/constants/support';
import { displayName } from '../users/users.service';
import { CreateMyTicketDto } from './dto/support.dto';

/** What the sender gets back right after raising a ticket. */
export interface CreatedTicket {
  ticketNumber: string;
  status: string;
  priority: string;
  subject: string;
  createdAt: Date;
  expectedResolution: string;
}

/** The sender's own view of a ticket. Internal fields (assignee, requester details) are not included. */
const MY_TICKET_SELECT = {
  id: true,
  ticketNumber: true,
  category: true,
  subject: true,
  message: true,
  priority: true,
  status: true,
  resolutionNote: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupportTicketSelect;

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Next ticket number, TKT-000001 upwards (the same series staff-created tickets use). */
  private async nextTicketNumber(): Promise<string> {
    const last = await this.prisma.supportTicket.findFirst({
      where: { ticketNumber: { startsWith: 'TKT-' } },
      orderBy: { createdAt: 'desc' },
      select: { ticketNumber: true },
    });
    const n = Number(last?.ticketNumber.replace(/\D/g, '') ?? 0);
    return `TKT-${String((Number.isFinite(n) ? n : 0) + 1).padStart(6, '0')}`;
  }

  /**
   * Raises a ticket on behalf of the signed-in user. Name, email, role and registration number all come from
   * the account, never from the request.
   */
  async createMyTicket(user: User, dto: CreateMyTicketDto): Promise<CreatedTicket> {
    const email = (user.email ?? '').trim().toLowerCase();
    if (!email) throw new BadRequestException('Your account has no email address, so we cannot raise a ticket.');

    const priority = dto.priority ?? 'NORMAL';
    const runner = await this.prisma.runnerRegistration.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { registrationNumber: true },
    });
    // Influencers have no race number: use the reference their dashboard shows.
    const influencer = user.role === 'INFLUENCER' ? await this.prisma.influencer.findUnique({ where: { userId: user.id }, select: { id: true } }) : null;
    const registrationNumber = influencer ? `INF-${influencer.id.slice(0, 8).toUpperCase()}` : (runner?.registrationNumber ?? null);

    for (let attempt = 0; attempt < 5; attempt++) {
      const ticketNumber = await this.nextTicketNumber();
      try {
        const ticket = await this.prisma.supportTicket.create({
          data: {
            ticketNumber,
            userId: user.id,
            requesterName: displayName(user).slice(0, 120),
            requesterEmail: email.slice(0, 160),
            requesterRole: user.role ?? null,
            registrationNumber,
            category: dto.topic,
            subject: dto.subject,
            message: dto.message,
            priority,
            status: 'OPEN',
          },
          select: { ticketNumber: true, status: true, priority: true, subject: true, createdAt: true },
        });
        this.logger.log(`Support ticket ${ticket.ticketNumber} raised by user ${user.id} (${dto.topic}, ${priority})`);
        await Promise.all([
          this.notifications.notifyUser({
            userId: user.id,
            category: 'SYSTEM',
            title: `Support ticket ${ticket.ticketNumber} raised`,
            message: `We received your ${dto.topic.toLowerCase()} request: "${ticket.subject}".`,
            href: supportHrefForRole(user.role),
          }),
          this.notifications.notifyAdmins({
            category: 'SYSTEM',
            title: `New support ticket ${ticket.ticketNumber}`,
            message: `${displayName(user)} raised a ${priority} ticket: "${ticket.subject}".`,
            href: '/admin/support',
          }),
        ]);
        return { ...ticket, expectedResolution: expectedResolution(priority) };
      } catch (error) {
        // Two tickets created at the same moment: take the next number.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
        throw error;
      }
    }
    throw new BadRequestException('We could not create your ticket. Please try again.');
  }

  /** The signed-in user's own tickets, newest first. Never returns anyone else's. */
  listMine(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: MY_TICKET_SELECT,
    });
  }
}
