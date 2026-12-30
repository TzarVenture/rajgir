import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InfluencersService } from './influencers.service';
import { YouTubeFetcher } from './youtube.fetcher';

const EVERY_MS = 60 * 60 * 1000;

/** Keeps YouTube numbers at most about a day old. Runs hourly, only when YOUTUBE_API_KEY is set. */
@Injectable()
export class YouTubeRefreshService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(YouTubeRefreshService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly influencers: InfluencersService,
    private readonly youtube: YouTubeFetcher,
  ) {}

  onApplicationBootstrap() {
    if (!this.youtube.enabled || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref();
    setTimeout(() => void this.tick(), 90_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const count = await this.influencers.refreshStale();
      if (count) this.logger.log(`YouTube numbers refreshed for ${count} account(s).`);
    } catch (err) {
      this.logger.error(`YouTube refresh failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
