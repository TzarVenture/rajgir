import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { VolunteerOpsService } from './volunteer-ops.service';
import { VOLUNTEER_SWEEP_MS } from './volunteers.rules';

/**
 * Sends shift reminders on a timer (every 15 minutes): each volunteer hears once, about a day before a shift, and
 * staff hear how many of those shifts are still unconfirmed. Each reminder is claimed with a guarded update first,
 * so several API instances send it once. Set VOLUNTEER_REMINDER_TIMER=off to disable it (tests do not start it).
 */
@Injectable()
export class VolunteerRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VolunteerRemindersService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly ops: VolunteerOpsService) {}

  onApplicationBootstrap() {
    if (process.env.VOLUNTEER_REMINDER_TIMER === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), VOLUNTEER_SWEEP_MS);
    this.timer.unref();
    setTimeout(() => void this.tick(), 90_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = new Date()) {
    if (this.running) return null;
    this.running = true;
    try {
      const result = await this.ops.runShiftReminders(now);
      if (result.reminded) this.logger.log(`Volunteer shifts: ${result.reminded} reminder(s) sent.`);
      return result;
    } catch (err) {
      this.logger.error(`Volunteer reminder run failed: ${(err as Error).message}`);
      return null;
    } finally {
      this.running = false;
    }
  }
}
