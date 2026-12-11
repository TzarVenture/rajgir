import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { detectImage } from '../storage/image-type';
import { publicFileUrl } from '../storage/public-url';
import { StorageService } from '../storage/storage.service';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** A person's own profile photo, kept in the public R2 bucket. The database only holds the file's key. */
@Injectable()
export class AvatarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async set(userId: string, file: { buffer?: Buffer; size?: number } | undefined): Promise<{ avatarUrl: string }> {
    if (!this.storage.configured) throw new ServiceUnavailableException('Photo upload is not set up yet. Please try again later.');
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException('Choose a photo to upload.');
    if (file.buffer.length > MAX_AVATAR_BYTES) throw new BadRequestException('The photo must be 2 MB or smaller.');
    const image = detectImage(file.buffer);
    if (!image) throw new BadRequestException('Use a JPEG, PNG or WebP photo.');

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
    const key = `avatars/${userId}/${randomUUID()}.${image.ext}`;
    await this.storage.put('public', key, file.buffer, image.contentType);
    try {
      await this.prisma.user.update({ where: { id: userId }, data: { avatarKey: key } });
    } catch (e) {
      await this.storage.delete('public', key); // do not leave an unused file behind
      throw e;
    }
    if (user?.avatarKey && user.avatarKey !== key) await this.storage.delete('public', user.avatarKey);
    return { avatarUrl: publicFileUrl(key)! };
  }

  async remove(userId: string): Promise<{ avatarUrl: null }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
    if (user?.avatarKey) {
      await this.prisma.user.update({ where: { id: userId }, data: { avatarKey: null } });
      await this.storage.delete('public', user.avatarKey);
    }
    return { avatarUrl: null };
  }
}
