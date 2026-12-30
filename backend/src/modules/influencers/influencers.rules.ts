import { randomInt } from 'crypto';

/** Everything about influencers and referral links that needs no database. */

export const PLATFORMS = ['INSTAGRAM', 'YOUTUBE', 'FACEBOOK', 'X', 'STRAVA', 'WEBSITE'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  INSTAGRAM: 'Instagram',
  YOUTUBE: 'YouTube',
  FACEBOOK: 'Facebook',
  X: 'X (Twitter)',
  STRAVA: 'Strava',
  WEBSITE: 'Website or blog',
};

export const MAX_SOCIAL_ACCOUNTS = 10;
export const MAX_COUNT = 2_000_000_000;

/** pending: waiting for staff. removed: deleted by staff, history kept, can be restored. */
export type InfluencerStatus = 'pending' | 'approved' | 'rejected' | 'suspended' | 'removed';
/** Statuses in which influencers may edit their own profile and accounts. */
export const EDITABLE_STATUSES: readonly string[] = ['pending', 'approved', 'rejected'];

export const REVIEW_DECISIONS = ['approve', 'reject', 'suspend', 'restore'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

/** Which status each staff decision leads to, and from which statuses it is allowed. */
export const REVIEW_TRANSITIONS: Record<ReviewDecision, { from: InfluencerStatus[]; to: InfluencerStatus; reasonRequired: boolean }> = {
  approve: { from: ['pending', 'rejected', 'suspended'], to: 'approved', reasonRequired: false },
  reject: { from: ['pending'], to: 'rejected', reasonRequired: true },
  suspend: { from: ['approved'], to: 'suspended', reasonRequired: true },
  restore: { from: ['removed'], to: 'pending', reasonRequired: false },
};

// ---------------------------------------------------------------------------------------------
// Social profiles
// ---------------------------------------------------------------------------------------------

export type ParsedProfile = { ok: true; handle: string; url: string } | { ok: false; error: string };

const HOSTS: Record<Exclude<Platform, 'WEBSITE'>, RegExp> = {
  INSTAGRAM: /^((www|m)\.)?instagram\.com$/,
  YOUTUBE: /^((www|m)\.)?youtube\.com$/,
  FACEBOOK: /^((www|m|web|mbasic|[a-z]{2}-[a-z]{2})\.)?(facebook|fb)\.com$/,
  X: /^((www|mobile|m)\.)?(x|twitter)\.com$/,
  STRAVA: /^(www\.)?strava\.com$/,
};

/** First path parts that are pages of the platform itself, not somebody's profile. */
const NOT_PROFILES: Record<Exclude<Platform, 'WEBSITE'>, readonly string[]> = {
  INSTAGRAM: ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'direct', 's', 'share'],
  YOUTUBE: ['watch', 'shorts', 'playlist', 'results', 'feed', 'live', 'embed'],
  FACEBOOK: ['share', 'sharer', 'groups', 'watch', 'reel', 'events', 'story.php', 'photo', 'photo.php', 'permalink.php', 'login', 'marketplace', 'home.php'],
  X: ['home', 'i', 'search', 'explore', 'intent', 'share', 'hashtag', 'settings', 'login'],
  STRAVA: ['activities', 'segments', 'routes', 'dashboard', 'login'],
};

const EXAMPLES: Record<Platform, string> = {
  INSTAGRAM: 'instagram.com/yourname',
  YOUTUBE: 'youtube.com/@yourchannel',
  FACEBOOK: 'facebook.com/yourpage',
  X: 'x.com/yourname',
  STRAVA: 'strava.com/athletes/12345',
  WEBSITE: 'https://yourblog.com',
};

function toUrl(input: string): URL | null {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[^/]+\.[a-z]+:\d/i.test(input) ? input : `https://${input}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * Turns what someone typed (a link, @name or plain name) into one normalised handle and a clean https link.
 * The link is always rebuilt from the handle, so tracking parameters and unsafe schemes never get stored.
 */
export function parseSocialProfile(platform: Platform, raw: string): ParsedProfile {
  const input = raw.trim();
  const example = EXAMPLES[platform];
  const bad: ParsedProfile = { ok: false, error: `Enter your ${PLATFORM_LABELS[platform]} profile, for example ${example}.` };
  if (!input || input.length > 500 || /\s/.test(input)) return bad;

  if (platform === 'WEBSITE') {
    const url = toUrl(input);
    if (!url || !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) || url.port) return bad;
    const path = url.pathname.replace(/\/+$/, '');
    const link = `https://${url.hostname}${path}`;
    const handle = `${url.hostname.replace(/^www\./, '')}${path}`.toLowerCase();
    return link.length <= 300 && handle.length <= 160 ? { ok: true, handle, url: link } : bad;
  }

  let parts: string[];
  let query = new URLSearchParams();
  if (/[/:]/.test(input) || /^(www\.)?(instagram|youtube|facebook|fb|twitter|x|strava)\.com$/i.test(input)) {
    const url = toUrl(input);
    if (!url) return bad;
    if (!HOSTS[platform].test(url.hostname.toLowerCase())) {
      return { ok: false, error: `This is not a ${PLATFORM_LABELS[platform]} link. Use a link such as ${example}.` };
    }
    parts = url.pathname.split('/').filter(Boolean).map(decode);
    query = url.searchParams;
  } else {
    parts = [input];
  }

  const first = parts[0] ?? '';
  if (!first) return bad;
  if (NOT_PROFILES[platform].includes(first.toLowerCase())) {
    return { ok: false, error: `This link opens a post or page, not a profile. Open your ${PLATFORM_LABELS[platform]} profile and copy its link.` };
  }
  const name = first.replace(/^@/, '');

  switch (platform) {
    case 'INSTAGRAM': {
      const handle = name.toLowerCase();
      return /^[a-z0-9._]{1,30}$/.test(handle) ? { ok: true, handle, url: `https://www.instagram.com/${handle}/` } : bad;
    }
    case 'X': {
      const handle = name.toLowerCase();
      return /^\w{1,15}$/.test(handle) ? { ok: true, handle, url: `https://x.com/${handle}` } : bad;
    }
    case 'YOUTUBE': {
      const kind = first.toLowerCase();
      if (['channel', 'c', 'user'].includes(kind) && parts.length > 1) {
        const id = parts[1];
        const valid = kind === 'channel' ? /^UC[\w-]{22}$/.test(id) : /^[\w.-]{1,100}$/.test(id);
        return valid ? { ok: true, handle: `${kind}/${id}`, url: `https://www.youtube.com/${kind}/${id}` } : bad;
      }
      if (!/^[\p{L}\p{M}\p{N}._·-]{3,30}$/u.test(name)) return bad;
      const handle = `@${name.toLowerCase()}`;
      return { ok: true, handle, url: `https://www.youtube.com/${encodeURI(handle)}` };
    }
    case 'FACEBOOK': {
      const kind = first.toLowerCase();
      if (kind === 'profile.php') {
        const id = query.get('id') ?? '';
        return /^\d{5,25}$/.test(id) ? { ok: true, handle: id, url: `https://www.facebook.com/profile.php?id=${id}` } : bad;
      }
      // Older addresses: /pages/Name/123 and /people/Name/123.
      if (['pages', 'people', 'pg'].includes(kind)) {
        const id = parts[parts.length - 1];
        if (/^\d{5,25}$/.test(id)) return { ok: true, handle: id, url: `https://www.facebook.com/profile.php?id=${id}` };
        return kind === 'pg' && parts[1] ? parseSocialProfile('FACEBOOK', parts[1]) : bad;
      }
      const handle = name.toLowerCase();
      return /^[a-z0-9.-]{3,80}$/.test(handle) ? { ok: true, handle, url: `https://www.facebook.com/${handle}` } : bad;
    }
    case 'STRAVA': {
      const kind = first.toLowerCase();
      const [section, id] = ['athletes', 'clubs', 'pros'].includes(kind) && parts[1] ? [kind, parts[1]] : ['athletes', name];
      return /^[\w-]{1,60}$/.test(id) ? { ok: true, handle: `${section}/${id}`, url: `https://www.strava.com/${section}/${id}` } : bad;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Referral links
// ---------------------------------------------------------------------------------------------

/** Pages a referral link may open. A fixed list, so a link can never send visitors to another site. */
export const REFERRAL_DESTINATIONS = ['/', '/register/runner', '/tourism'] as const;

export const REFERRAL_CODE = /^[A-Z0-9](?:[A-Z0-9-]{2,22})[A-Z0-9]$/;

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  const code = (raw ?? '').trim().toUpperCase();
  return REFERRAL_CODE.test(code) ? code : null;
}

/** No 0/O or 1/I: codes are read aloud in videos. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** RAVI-7KQ2: the start of the creator's name plus a random part. */
export function generateReferralCode(name: string): string {
  const base = name.normalize('NFKD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || 'RUN';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${base}-${tail}`;
}

const BOT =
  /(?<!cu)bot\b|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-external|whatsapp\/|embedly|headless|lighthouse|curl\/|wget|python-|node-fetch|axios|go-http-client|okhttp|java\/|monitor|uptime/i;

/** Link previews and crawlers (WhatsApp, Facebook, Telegram, search engines...). An empty user agent is never a person. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? '').trim();
  return !ua || BOT.test(ua);
}
