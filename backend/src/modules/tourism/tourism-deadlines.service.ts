import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DEADLINE_SWEEP_MS } from './tourism.rules';
import { TourismService } from './tourism.service';

/**
 * Runs the tourism booking deadlines on a timer (every few minutes): expires unanswered requests and unpaid
 * acceptances with a notice to both sides, and sends one reminder before each deadline.
 * Safe with several API instances: every row is claimed with a status-guarded update before anyone is notified.
 * Set TOURISM_DEADLINE_TIMER=off to disable it (tests do not start it at all).
 */
@Injectable()
export class TourismDeadlinesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TourismDeadlinesService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly tourism: TourismService) {}

  onApplicationBootstrap() {
    if (process.env.TOURISM_DEADLINE_TIMER === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), DEADLINE_SWEEP_MS);
    this.timer.unref();
    // First run shortly after start, so a restart does not delay overdue notices by a full interval.
    setTimeout(() => void this.tick(), 30_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One sweep. Overlapping runs are skipped; errors are logged and the next run tries again. */
  async tick(now = new Date()) {
    if (this.running) return null;
    this.running = true;
    try {
      const result = await this.tourism.runDeadlines(now);
      if (result.expired || result.reminded) this.logger.log(`Tourism deadlines: ${result.expired} expired, ${result.reminded} reminders sent.`);
      return result;
    } catch (err) {
      this.logger.error(`Tourism deadline run failed: ${(err as Error).message}`);
      return null;
    } finally {
      this.running = false;
    }
  }
}
