import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const SWEEP_MS = 60 * 60 * 1000;
const BATCH = 100;

/**
 * Deletes finished statuses and their files, every hour. Readers never depend on it: an expired status is already
 * hidden by the queries. One with a report still waiting is kept until staff decide. Each row is claimed by its own
 * guarded delete, so several API instances can run this together. STATUS_CLEANUP_TIMER=off turns the timer off.
 */
@Injectable()
export class StatusCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(StatusCleanupService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.STATUS_CLEANUP_TIMER === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), SWEEP_MS);
    this.timer.unref();
    setTimeout(() => void this.tick(), 120_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let deleted = 0;
    try {
      const finished: Prisma.RunnerStatusWhereInput = {
        OR: [{ expiresAt: { lte: now } }, { state: 'DELETED' }],
        reports: { none: { status: 'PENDING' } },
      };
      for (;;) {
        const rows = await this.prisma.runnerStatus.findMany({ where: finished, select: { id: true, mediaKey: true }, take: BATCH });
        for (const row of rows) {
          const { count } = await this.prisma.runnerStatus.deleteMany({ where: { AND: [{ id: row.id }, finished] } });
          if (!count) continue;
          deleted += 1;
          if (row.mediaKey) await this.storage.delete('private', row.mediaKey);
        }
        if (rows.length < BATCH) break;
      }
      if (deleted) this.logger.log(`Deleted ${deleted} finished status(es).`);
    } catch (err) {
      this.logger.error(`Status cleanup failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
    return deleted;
  }
}
