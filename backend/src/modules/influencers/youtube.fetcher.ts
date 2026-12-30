import { Injectable, Logger } from '@nestjs/common';
import { MAX_COUNT } from './influencers.rules';

export interface YouTubeChannel {
  displayName: string | null;
  avatarUrl: string | null;
  /** Null when the channel hides its subscriber count. */
  followers: number | null;
  totalViews: number | null;
  videoCount: number | null;
}

export type YouTubeResult = { status: 'ok'; channel: YouTubeChannel } | { status: 'not_found' } | { status: 'unavailable'; reason: string };

const ENDPOINT = 'https://www.googleapis.com/youtube/v3/channels';
const TIMEOUT_MS = 6_000;

const count = (raw: unknown, max = Number.MAX_SAFE_INTEGER): number | null => {
  const n = Number(raw);
  return raw !== undefined && raw !== null && Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
};

/**
 * Public channel numbers from the YouTube Data API (channels.list, 1 quota unit). Needs only YOUTUBE_API_KEY; without
 * it every call answers "unavailable" and the influencer types the number instead.
 */
@Injectable()
export class YouTubeFetcher {
  private readonly logger = new Logger(YouTubeFetcher.name);

  get enabled(): boolean {
    return Boolean(process.env.YOUTUBE_API_KEY?.trim());
  }

  /** `handle` as normalised by parseSocialProfile: @name, channel/UC..., user/name or c/name. */
  async fetch(handle: string): Promise<YouTubeResult> {
    const key = process.env.YOUTUBE_API_KEY?.trim();
    if (!key) return { status: 'unavailable', reason: 'Automatic YouTube numbers are not set up.' };

    const query = new URLSearchParams({ part: 'snippet,statistics' });
    if (handle.startsWith('@')) query.set('forHandle', handle);
    else if (handle.startsWith('channel/')) query.set('id', handle.slice(8));
    else if (handle.startsWith('user/')) query.set('forUsername', handle.slice(5));
    else return { status: 'unavailable', reason: 'Use the channel @handle to get the numbers automatically.' };

    try {
      // The key goes in a header, so it never shows up in a logged address.
      const res = await fetch(`${ENDPOINT}?${query}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        this.logger.warn(`YouTube answered ${res.status}`);
        return { status: 'unavailable', reason: 'YouTube did not answer. It will be tried again later.' };
      }
      const body = (await res.json()) as { items?: Array<{ snippet?: any; statistics?: any }> };
      const item = body.items?.[0];
      if (!item) return { status: 'not_found' };
      const avatar = item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url;
      return {
        status: 'ok',
        channel: {
          displayName: typeof item.snippet?.title === 'string' ? item.snippet.title.slice(0, 160) : null,
          avatarUrl: typeof avatar === 'string' && avatar.startsWith('https://') && avatar.length <= 500 ? avatar : null,
          followers: item.statistics?.hiddenSubscriberCount ? null : count(item.statistics?.subscriberCount, MAX_COUNT),
          totalViews: count(item.statistics?.viewCount),
          videoCount: count(item.statistics?.videoCount, MAX_COUNT),
        },
      };
    } catch (err) {
      this.logger.warn(`YouTube could not be reached: ${(err as Error).name}`);
      return { status: 'unavailable', reason: 'YouTube did not answer. It will be tried again later.' };
    }
  }
}
