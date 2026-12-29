import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import { MediaKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { detectFile, maxBytesFor, objectKey, stripJpegLocation } from '../content/content.util';
import { publicFileUrl } from '../storage/public-url';
import { StorageService } from '../storage/storage.service';
import { UNUSED_UPLOAD_MS } from './feed.rules';

const MB = 1024 * 1024;

/** Photos and videos of feed posts, kept in the public R2 bucket under random keys. */
@Injectable()
export class FeedMediaService {
  private readonly logger = new Logger(FeedMediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Stores a file for a post that is still being written. It is attached when the post is published. */
  async upload(userId: string, file: { buffer?: Buffer } | undefined, size: { width?: number; height?: number } = {}) {
    if (!this.storage.configured) throw new ServiceUnavailableException('File upload is not set up yet. Please try again later.');
    const buffer = file?.buffer;
    if (!buffer || buffer.length === 0) throw new BadRequestException('Choose a file to upload.');
    const detected = detectFile(buffer);
    if (!detected || detected.kind === 'DOCUMENT') throw new BadRequestException('Use a JPEG, PNG or WebP photo, or an MP4 or WebM video.');
    const limit = maxBytesFor(detected.kind);
    if (buffer.length > limit) {
      throw new PayloadTooLargeException(`The ${detected.kind === 'IMAGE' ? 'photo' : 'video'} must be ${Math.round(limit / MB)} MB or smaller.`);
    }

    await this.removeUnused(userId);

    const body = detected.ext === 'jpg' ? stripJpegLocation(buffer) : buffer;
    const key = objectKey('feed', detected.ext);
    await this.storage.put('public', key, body, detected.contentType);
    try {
      const row = await this.prisma.feedMedia.create({
        data: { ownerId: userId, kind: detected.kind as MediaKind, key, width: size.width ?? null, height: size.height ?? null },
      });
      return { id: row.id, kind: row.kind, url: publicFileUrl(key), width: row.width, height: row.height };
    } catch (e) {
      await this.storage.delete('public', key); // do not leave an unused file behind
      throw e;
    }
  }

  /** The writer removed a file from the post they had not published yet. */
  async discard(userId: string, id: string) {
    const row = await this.prisma.feedMedia.findFirst({ where: { id, ownerId: userId, postId: null } });
    if (!row) throw new NotFoundException('File not found.');
    // Delete the row first, and only if still unused: publishing at the same moment must win.
    const { count } = await this.prisma.feedMedia.deleteMany({ where: { id, postId: null } });
    if (count) await this.storage.delete('public', row.key);
    return { deleted: count > 0 };
  }

  /** Best effort: a leftover file must never block a delete. */
  async removeFiles(keys: string[]) {
    for (const key of keys) await this.storage.delete('public', key);
  }

  /** Drafts that were closed without publishing or removing their files. */
  private async removeUnused(userId: string) {
    try {
      const where = { ownerId: userId, postId: null, createdAt: { lt: new Date(Date.now() - UNUSED_UPLOAD_MS) } };
      const stale = await this.prisma.feedMedia.findMany({ where, select: { id: true, key: true }, take: 20 });
      if (stale.length === 0) return;
      await this.prisma.feedMedia.deleteMany({ where: { id: { in: stale.map((s) => s.id) }, postId: null } });
      await this.removeFiles(stale.map((s) => s.key));
    } catch (e) {
      this.logger.warn(`Could not clear unused uploads: ${(e as Error).message}`);
    }
  }
}
