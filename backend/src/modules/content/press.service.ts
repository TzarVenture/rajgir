import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { auditContent, type ContentActor } from './content-audit';
import { slugify } from './content.util';
import type { ContentStatusDto, CreatePressReleaseDto, UpdatePressReleaseDto } from './dto/content.dto';
import { MediaService, type UploadedFileLike } from './media.service';

/** Press releases: written and published from the admin console; public once published and the publish time has passed. */
@Injectable()
export class PressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  list() {
    return this.prisma.pressRelease.findMany({
      orderBy: [{ publishedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
      select: { id: true, slug: true, title: true, summary: true, status: true, publishedAt: true, coverUrl: true, attachmentName: true, updatedAt: true, updatedByEmail: true },
      take: 1000,
    });
  }

  async get(id: string) {
    const release = await this.prisma.pressRelease.findUnique({ where: { id } });
    if (!release) throw new NotFoundException('Press release not found.');
    return release;
  }

  async create(dto: CreatePressReleaseDto, actor: ContentActor) {
    const slug = dto.slug ?? (await this.freeSlug(slugify(dto.title, 120)));
    await this.assertSlugFree(slug);
    const release = await this.prisma.pressRelease.create({
      data: { slug, title: dto.title, summary: dto.summary, body: normalizeBody(dto.body), createdByEmail: actor.email, updatedByEmail: actor.email },
    });
    await auditContent(this.prisma, actor, 'CREATE_PRESS_RELEASE', 'PRESS_RELEASE', `Drafted press release "${release.title}"`, release.id);
    return release;
  }

  async update(id: string, dto: UpdatePressReleaseDto, actor: ContentActor) {
    const current = await this.get(id);
    if (dto.slug && dto.slug !== current.slug) await this.assertSlugFree(dto.slug);
    const updated = await this.prisma.pressRelease.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
        ...(dto.body !== undefined ? { body: normalizeBody(dto.body) } : {}),
        ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
        updatedByEmail: actor.email,
      },
    });
    await auditContent(this.prisma, actor, 'UPDATE_PRESS_RELEASE', 'PRESS_RELEASE', `Edited press release "${updated.title}"`, id);
    return updated;
  }

  async setStatus(id: string, dto: ContentStatusDto, actor: ContentActor) {
    const current = await this.get(id);
    const when = dto.publishedAt ? new Date(dto.publishedAt) : null;
    if (when && Number.isNaN(when.getTime())) throw new BadRequestException('Choose a valid publish date.');
    const publishedAt = dto.status === 'PUBLISHED' ? (when ?? current.publishedAt ?? new Date()) : current.publishedAt;
    const updated = await this.prisma.pressRelease.update({ where: { id }, data: { status: dto.status, publishedAt, updatedByEmail: actor.email } });
    const scheduled = dto.status === 'PUBLISHED' && publishedAt && publishedAt.getTime() > Date.now();
    await auditContent(
      this.prisma,
      actor,
      `PRESS_RELEASE_${dto.status}`,
      'PRESS_RELEASE',
      scheduled ? `Scheduled "${current.title}" for ${publishedAt!.toISOString()}` : `Press release "${current.title}" set to ${dto.status.toLowerCase()}`,
      id,
    );
    return updated;
  }

  async remove(id: string, actor: ContentActor) {
    const current = await this.get(id);
    await this.prisma.pressRelease.delete({ where: { id } });
    await this.media.removeFiles([current.coverKey, current.attachmentKey]);
    await auditContent(this.prisma, actor, 'DELETE_PRESS_RELEASE', 'PRESS_RELEASE', `Deleted press release "${current.title}"`, id);
    return { success: true };
  }

  async setCover(id: string, file: UploadedFileLike | undefined, actor: ContentActor) {
    const current = await this.get(id);
    const stored = await this.media.store(file, ['IMAGE'], 'press');
    const updated = await this.prisma.pressRelease.update({ where: { id }, data: { coverKey: stored.key, coverUrl: stored.url, updatedByEmail: actor.email } });
    await this.media.removeFiles([current.coverKey]);
    return updated;
  }

  async removeCover(id: string, actor: ContentActor) {
    const current = await this.get(id);
    const updated = await this.prisma.pressRelease.update({ where: { id }, data: { coverKey: null, coverUrl: null, updatedByEmail: actor.email } });
    await this.media.removeFiles([current.coverKey]);
    return updated;
  }

  async setAttachment(id: string, file: UploadedFileLike | undefined, actor: ContentActor) {
    const current = await this.get(id);
    const stored = await this.media.store(file, ['DOCUMENT', 'IMAGE'], 'press');
    const name = stored.originalName ?? `${current.slug}.${stored.mime === 'application/pdf' ? 'pdf' : stored.mime === 'application/zip' ? 'zip' : 'jpg'}`;
    const updated = await this.prisma.pressRelease.update({
      where: { id },
      data: { attachmentKey: stored.key, attachmentUrl: stored.url, attachmentName: name, updatedByEmail: actor.email },
    });
    await this.media.removeFiles([current.attachmentKey]);
    return updated;
  }

  async removeAttachment(id: string, actor: ContentActor) {
    const current = await this.get(id);
    const updated = await this.prisma.pressRelease.update({
      where: { id },
      data: { attachmentKey: null, attachmentUrl: null, attachmentName: null, updatedByEmail: actor.email },
    });
    await this.media.removeFiles([current.attachmentKey]);
    return updated;
  }

  private async assertSlugFree(slug: string) {
    if (await this.prisma.pressRelease.findUnique({ where: { slug }, select: { id: true } })) {
      throw new BadRequestException('Another press release already uses this web address.');
    }
  }

  private async freeSlug(base: string): Promise<string> {
    for (let i = 0; i < 50; i++) {
      const slug = i === 0 ? base : `${base}-${i + 1}`;
      if (!(await this.prisma.pressRelease.findUnique({ where: { slug }, select: { id: true } }))) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
  }
}

/** Plain text with blank-line paragraphs: unify line endings and trim trailing space. Never HTML. */
function normalizeBody(body: string): string {
  return body.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
}
