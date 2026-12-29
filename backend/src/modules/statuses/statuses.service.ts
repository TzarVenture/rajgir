import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, type RunnerStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { connectedWith, notBlockedWith } from '../connections/connections.rules';
import { detectFile, maxBytesFor, objectKey, stripJpegLocation } from '../content/content.util';
import { cleanText } from '../feed/feed.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { publicFileUrl } from '../storage/public-url';
import { StorageService } from '../storage/storage.service';
import { displayName } from '../users/users.service';
import type { CreateStatusDto, ReportStatusDto, UpdateStatusDto } from './dto/statuses.dto';
import { MAX_ACTIVE_STATUSES, MAX_PEOPLE, MAX_VIEWERS, STATUS_LIFETIME_MS, linkSeconds, orderPeople } from './statuses.rules';

const NOT_FOUND = 'This status is no longer available.';
const MB = 1024 * 1024;
const PERSON = { id: true, firstName: true, lastName: true, avatarKey: true } satisfies Prisma.UserSelect;

export function personView(user: Prisma.UserGetPayload<{ select: typeof PERSON }>) {
  return { id: user.id, name: displayName(user) || 'Runner', avatarUrl: publicFileUrl(user.avatarKey) };
}

/** Updates runners share with their accepted followers for 24 hours. */
@Injectable()
export class StatusesService {
  private readonly logger = new Logger(StatusesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The one rule for who may see a status. Every read, view and report goes through it. */
  private visibleTo(viewerId: string): Prisma.RunnerStatusWhereInput {
    return {
      state: 'VISIBLE',
      expiresAt: { gt: new Date() },
      author: { role: 'RUNNER', status: 'ACTIVE' },
      OR: [
        { authorId: viewerId },
        { author: { AND: [connectedWith(viewerId), notBlockedWith(viewerId)] } },
      ],
    };
  }

  private async statusView(row: RunnerStatus, extra: { seen: boolean; viewCount?: number }) {
    return {
      id: row.id,
      kind: row.kind,
      body: row.body,
      background: row.background,
      mediaUrl: await this.mediaUrl(row),
      width: row.width,
      height: row.height,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
      seen: extra.seen,
      /** Only on the author's own statuses. */
      viewCount: extra.viewCount ?? null,
    };
  }

  private async mediaUrl(row: Pick<RunnerStatus, 'id' | 'mediaKey' | 'expiresAt'>): Promise<string | null> {
    if (!row.mediaKey) return null;
    try {
      return await this.storage.signedUrl(row.mediaKey, linkSeconds(row.expiresAt));
    } catch (e) {
      this.logger.warn(`No link for the file of status ${row.id}: ${(e as Error).message}`);
      return null;
    }
  }

  private mineInclude() {
    return { _count: { select: { views: { where: { viewer: { status: 'ACTIVE' as const } } } } } } satisfies Prisma.RunnerStatusInclude;
  }

  /** My statuses, and those of my connections grouped by person. Within a person the oldest comes first. */
  async list(viewerId: string) {
    const visible = this.visibleTo(viewerId);
    const [mine, others] = await Promise.all([
      this.prisma.runnerStatus.findMany({ where: { AND: [visible, { authorId: viewerId }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: this.mineInclude() }),
      this.prisma.runnerStatus.findMany({
        where: { AND: [visible, { authorId: { not: viewerId }, reports: { none: { reporterId: viewerId } } }] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_PEOPLE * MAX_ACTIVE_STATUSES,
        include: { author: { select: PERSON }, views: { where: { viewerId }, select: { viewerId: true } } },
      }),
    ]);

    const byAuthor = new Map<string, typeof others>();
    for (const row of others) byAuthor.set(row.authorId, [row, ...(byAuthor.get(row.authorId) ?? [])]);
    const groups = [...byAuthor.values()].map((rows) => ({
      rows,
      hasUnseen: rows.some((r) => r.views.length === 0),
      latestAt: rows[rows.length - 1].createdAt.toISOString(),
    }));

    return {
      mine: await Promise.all(mine.map((r) => this.statusView(r, { seen: true, viewCount: r._count.views }))),
      people: await Promise.all(
        orderPeople(groups)
          .slice(0, MAX_PEOPLE)
          .map(async (g) => ({
            person: personView(g.rows[0].author),
            hasUnseen: g.hasUnseen,
            latestAt: g.latestAt,
            statuses: await Promise.all(g.rows.map((r) => this.statusView(r, { seen: r.views.length > 0 }))),
          })),
      ),
    };
  }

  /** One request carries the text and the file, so there is never an upload without a status. */
  async create(userId: string, dto: CreateStatusDto, file?: { buffer?: Buffer }) {
    const body = cleanText(dto.body);
    const buffer = file?.buffer;
    if (file && !buffer?.length) throw new BadRequestException('The file is empty. Choose another one.');
    if (!buffer && !body) throw new BadRequestException('Write something or add a photo or video.');

    const active = await this.prisma.runnerStatus.count({ where: { authorId: userId, state: 'VISIBLE', expiresAt: { gt: new Date() } } });
    if (active >= MAX_ACTIVE_STATUSES) throw new BadRequestException(`You can have ${MAX_ACTIVE_STATUSES} statuses at a time. Delete one to add another.`);

    const now = new Date();
    const data = { authorId: userId, body, createdAt: now, expiresAt: new Date(now.getTime() + STATUS_LIFETIME_MS) };
    if (!buffer) {
      const row = await this.prisma.runnerStatus.create({ data: { ...data, kind: 'TEXT', background: dto.background ?? 'red' } });
      return this.statusView(row, { seen: true, viewCount: 0 });
    }

    if (!this.storage.privateConfigured) throw new ServiceUnavailableException('Photos and videos are not set up yet. You can still share text.');
    const detected = detectFile(buffer);
    if (!detected || detected.kind === 'DOCUMENT') throw new BadRequestException('Use a JPEG, PNG or WebP photo, or an MP4 or WebM video.');
    const limit = maxBytesFor(detected.kind);
    if (buffer.length > limit) throw new PayloadTooLargeException(`The ${detected.kind === 'IMAGE' ? 'photo' : 'video'} must be ${Math.round(limit / MB)} MB or smaller.`);

    const key = objectKey('status', detected.ext);
    await this.storage.put('private', key, detected.ext === 'jpg' ? stripJpegLocation(buffer) : buffer, detected.contentType);
    try {
      const row = await this.prisma.runnerStatus.create({ data: { ...data, kind: detected.kind, mediaKey: key, width: dto.width ?? null, height: dto.height ?? null } });
      return await this.statusView(row, { seen: true, viewCount: 0 });
    } catch (e) {
      await this.storage.delete('private', key); // do not leave an unused file behind
      throw e;
    }
  }

  /** The author's own status while it is showing. Anyone else gets the same answer as for a missing one. */
  private async requireMine(userId: string, id: string) {
    const row = await this.prisma.runnerStatus.findFirst({ where: { id, authorId: userId, state: 'VISIBLE', expiresAt: { gt: new Date() } }, include: this.mineInclude() });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  /** Text, caption or colour. The 24 hours keep running from when it was posted. */
  async update(userId: string, id: string, dto: UpdateStatusDto) {
    const row = await this.requireMine(userId, id);
    const body = cleanText(dto.body);
    if (row.kind === 'TEXT' && !body) throw new BadRequestException('Write something first.');
    const background = row.kind === 'TEXT' ? (dto.background ?? row.background) : row.background;
    const changed = body !== row.body || background !== row.background;
    const saved = changed ? await this.prisma.runnerStatus.update({ where: { id }, data: { body, background, editedAt: new Date() } }) : row;
    return this.statusView(saved, { seen: true, viewCount: row._count.views });
  }

  /** Gone for everyone at once. While a report is waiting the row is only hidden, so staff can still judge it. */
  async remove(userId: string, id: string) {
    const row = await this.requireMine(userId, id);
    const { count } = await this.prisma.runnerStatus.deleteMany({ where: { id, reports: { none: { status: 'PENDING' } } } });
    if (count === 0) await this.prisma.runnerStatus.updateMany({ where: { id, state: 'VISIBLE' }, data: { state: 'DELETED' } });
    else if (row.mediaKey) await this.storage.delete('private', row.mediaKey);
    return { deleted: true };
  }

  async markSeen(viewerId: string, id: string) {
    const row = await this.prisma.runnerStatus.findFirst({ where: { AND: [{ id }, this.visibleTo(viewerId)] }, select: { authorId: true } });
    if (!row) throw new NotFoundException(NOT_FOUND);
    if (row.authorId !== viewerId) await this.prisma.runnerStatusView.createMany({ data: [{ statusId: id, viewerId }], skipDuplicates: true });
    return { seen: true };
  }

  /** Who opened it, latest first. For its author only. */
  async viewers(userId: string, id: string) {
    const row = await this.requireMine(userId, id);
    const views = await this.prisma.runnerStatusView.findMany({
      where: { statusId: id, viewer: { status: 'ACTIVE' } },
      orderBy: { createdAt: 'desc' },
      take: MAX_VIEWERS,
      select: { createdAt: true, viewer: { select: PERSON } },
    });
    return { total: row._count.views, viewers: views.map((v) => ({ ...personView(v.viewer), seenAt: v.createdAt.toISOString() })) };
  }

  /** Once per runner and status. It disappears for the reporter; staff decide about everyone else. */
  async report(viewerId: string, id: string, dto: ReportStatusDto) {
    const row = await this.prisma.runnerStatus.findFirst({ where: { AND: [{ id }, this.visibleTo(viewerId)] }, select: { authorId: true } });
    if (!row) throw new NotFoundException(NOT_FOUND);
    if (row.authorId === viewerId) throw new BadRequestException('You cannot report your own status.');
    const { count } = await this.prisma.runnerStatusReport.createMany({
      data: [{ statusId: id, reporterId: viewerId, reason: dto.reason, details: cleanText(dto.details) || null }],
      skipDuplicates: true,
    });
    if (count && (await this.prisma.runnerStatusReport.count({ where: { statusId: id, status: 'PENDING' } })) === 1) {
      await this.notifications.notifyAdmins({
        category: 'SYSTEM',
        title: 'A runner status was reported',
        message: `Reason: ${dto.reason}. Review it in Moderation Reports.`,
        href: '/admin/moderation-reports?tab=status',
      });
    }
    return { reported: true };
  }
}
