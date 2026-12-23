import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { SponsorDealsService } from './sponsor-deals.service';
import { SPONSOR_SWEEP_MS } from './sponsors.rules';

/**
 * Sends sponsor payment reminders on a timer (hourly): one notice a few days before a request's due date, or as soon
 * as it is found overdue. Each reminder is claimed with a guarded update first, so several API instances send it once.
 * Set SPONSOR_REMINDER_TIMER=off to disable it (tests do not start it).
 */
@Injectable()
export class SponsorRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SponsorRemindersService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly deals: SponsorDealsService) {}

  onApplicationBootstrap() {
    if (process.env.SPONSOR_REMINDER_TIMER === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), SPONSOR_SWEEP_MS);
    this.timer.unref();
    setTimeout(() => void this.tick(), 60_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = new Date()) {
    if (this.running) return null;
    this.running = true;
    try {
      const result = await this.deals.runPaymentReminders(now);
      if (result.reminded) this.logger.log(`Sponsor payments: ${result.reminded} reminder(s) sent.`);
      return result;
    } catch (err) {
      this.logger.error(`Sponsor reminder run failed: ${(err as Error).message}`);
      return null;
    } finally {
      this.running = false;
    }
  }
}
