import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';

/*
 * Account deletion removes a runner's statuses by cascade, but not their files in the private bucket. Read the keys
 * before the database delete, and remove the files only after it has succeeded.
 */

export async function statusFileKeys(prisma: PrismaService, userId: string): Promise<string[]> {
  const rows = await prisma.runnerStatus.findMany({ where: { authorId: userId, mediaKey: { not: null } }, select: { mediaKey: true } });
  return rows.flatMap((r) => (r.mediaKey ? [r.mediaKey] : []));
}

export async function removeStatusFiles(storage: StorageService | undefined, keys: string[]): Promise<void> {
  for (const key of keys) await storage?.delete('private', key);
}
