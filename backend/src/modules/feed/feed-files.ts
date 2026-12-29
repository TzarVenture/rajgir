import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';

/*
 * Account deletion removes a person's feed rows by cascade, but not their files in R2. Read the keys
 * before the database delete, and remove the files only after it has succeeded.
 */

export async function feedFileKeys(prisma: PrismaService, userId: string): Promise<string[]> {
  const rows = await prisma.feedMedia.findMany({ where: { ownerId: userId }, select: { key: true } });
  return rows.map((r) => r.key);
}

export async function removeFeedFiles(storage: StorageService | undefined, keys: string[]): Promise<void> {
  for (const key of keys) await storage?.delete('public', key);
}
