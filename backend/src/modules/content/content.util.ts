import { randomBytes } from 'node:crypto';
import { detectImage } from '../storage/image-type';

/* ------------------------------------------------------------------------------------------------
 * Pure helpers for results and media publishing. No database, no network: everything here is unit-tested.
 * ---------------------------------------------------------------------------------------------- */

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
/** The largest single upload the API accepts (multer limit); each kind is then checked against its own limit. */
export const MAX_UPLOAD_BYTES = MAX_VIDEO_BYTES;

export type UploadKind = 'IMAGE' | 'VIDEO' | 'DOCUMENT';

export interface DetectedFile {
  kind: UploadKind;
  ext: string;
  contentType: string;
}

/**
 * What a file really is, from its first bytes (never the name or what the browser claims).
 * Allowed: JPEG / PNG / WebP photos, MP4 / WebM clips, PDF and ZIP documents. SVG and HTML are never accepted,
 * because a public bucket would serve them as active content.
 */
export function detectFile(buf: Buffer): DetectedFile | null {
  const image = detectImage(buf);
  if (image) return { kind: 'IMAGE', ext: image.ext, contentType: image.contentType };
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return { kind: 'VIDEO', ext: 'mp4', contentType: 'video/mp4' };
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'VIDEO', ext: 'webm', contentType: 'video/webm' };
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') return { kind: 'DOCUMENT', ext: 'pdf', contentType: 'application/pdf' };
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x504b0304) return { kind: 'DOCUMENT', ext: 'zip', contentType: 'application/zip' };
  return null;
}

export function maxBytesFor(kind: UploadKind): number {
  return kind === 'IMAGE' ? MAX_IMAGE_BYTES : kind === 'VIDEO' ? MAX_VIDEO_BYTES : MAX_DOCUMENT_BYTES;
}

/** A random, never-reused object key: `content/<folder>/<yyyy>/<random>.<ext>`. */
export function objectKey(folder: string, ext: string, now = new Date()): string {
  return `content/${folder}/${now.getUTCFullYear()}/${randomBytes(16).toString('hex')}.${ext}`;
}

/** A file name safe to show and to use in a download, without any path. */
export function cleanFileName(name: string | undefined | null): string | null {
  if (!name) return null;
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').trim().slice(0, 200);
  return cleaned || null;
}

// ------------------------------------------------------------------------------------------------
// Photo privacy: phones and many cameras write the GPS position into a JPEG. Before a photo goes into the
// public bucket the GPS block is blanked and XMP (which can repeat it) is removed. Orientation and the rest
// of EXIF are kept, so photos still display the right way up.
// ------------------------------------------------------------------------------------------------

const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

/** Returns a copy of the JPEG with its GPS data blanked and XMP segments dropped. Other files are returned as is. */
export function stripJpegLocation(input: Buffer): Buffer {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return input;
  const out: Buffer[] = [input.subarray(0, 2)];
  let pos = 2;
  while (pos + 4 <= input.length) {
    if (input[pos] !== 0xff) break; // not a marker: leave the rest untouched
    const marker = input[pos + 1];
    if (marker === 0xda || marker === 0xd9) break; // start of scan / end of image: the rest is image data
    const len = input.readUInt16BE(pos + 2);
    if (len < 2 || pos + 2 + len > input.length) break;
    const segment = Buffer.from(input.subarray(pos, pos + 2 + len));
    if (marker === 0xe1) {
      const payload = segment.subarray(4);
      if (payload.subarray(0, 29).toString('latin1').startsWith('http://ns.adobe.com/xap/1.0/')) {
        pos += 2 + len; // XMP: dropped entirely
        continue;
      }
      if (payload.subarray(0, 6).toString('latin1') === 'Exif\0\0') blankGps(payload.subarray(6));
    }
    out.push(segment);
    pos += 2 + len;
  }
  out.push(input.subarray(pos));
  return Buffer.concat(out);
}

/** Blanks the GPS IFD of a TIFF/EXIF block in place (the GPS pointer is kept, pointing at an empty directory). */
function blankGps(tiff: Buffer): void {
  if (tiff.length < 8) return;
  const order = tiff.subarray(0, 2).toString('latin1');
  if (order !== 'II' && order !== 'MM') return;
  const le = order === 'II';
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd0 = u32(4);
  if (ifd0 + 2 > tiff.length) return;
  const count = u16(ifd0);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > tiff.length) return;
    if (u16(entry) !== 0x8825) continue;
    const gps = u32(entry + 8);
    if (gps + 2 > tiff.length) return;
    const gpsCount = u16(gps);
    for (let j = 0; j < gpsCount; j++) {
      const g = gps + 2 + j * 12;
      if (g + 12 > tiff.length) break;
      const size = (TYPE_SIZES[u16(g + 2)] ?? 1) * u32(g + 4);
      if (size > 4) {
        const at = u32(g + 8);
        if (at + size <= tiff.length) tiff.fill(0, at, at + size);
      }
      tiff.fill(0, g, g + 12);
    }
    tiff.fill(0, gps, gps + 2); // the GPS directory now has 0 entries
    return;
  }
}

// ------------------------------------------------------------------------------------------------
// Video links
// ------------------------------------------------------------------------------------------------

export type EmbedProvider = 'YOUTUBE' | 'VIMEO' | 'CLOUDFLARE' | 'INSTAGRAM';

export interface ParsedEmbed {
  provider: EmbedProvider;
  /** YouTube: 11-char id. Vimeo: "123456" or "123456:hash" (unlisted). Cloudflare: "uid" or "customer-code/uid". */
  id: string;
  /** The normal watch address, stored as the item's url. */
  url: string;
}

/** Recognises YouTube, Vimeo and Cloudflare Stream links. Anything else is refused (null). */
export function parseVideoUrl(raw: string): ParsedEmbed | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  const parts = u.pathname.split('/').filter(Boolean);

  const yt = /^[A-Za-z0-9_-]{11}$/;
  if (host === 'youtu.be' && parts[0] && yt.test(parts[0])) return youtube(parts[0]);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    if (parts[0] === 'watch' && v && yt.test(v)) return youtube(v);
    if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '') && parts[1] && yt.test(parts[1])) return youtube(parts[1]);
    return null;
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const nums = parts.filter((p) => /^\d{1,12}$/.test(p));
    const id = nums[0];
    if (!id) return null;
    const after = parts[parts.indexOf(id) + 1];
    const hash = u.searchParams.get('h') ?? (after && /^[a-f0-9]{6,20}$/i.test(after) ? after : null);
    const full = hash ? `${id}:${hash}` : id;
    return { provider: 'VIMEO', id: full, url: hash ? `https://vimeo.com/${id}/${hash}` : `https://vimeo.com/${id}` };
  }

  const uid = /^[a-f0-9]{32}$/i;
  const customer = /^(customer-[a-z0-9]+)\.cloudflarestream\.com$/.exec(host);
  if (customer && parts[0] && uid.test(parts[0])) {
    const id = `${customer[1]}/${parts[0].toLowerCase()}`;
    return { provider: 'CLOUDFLARE', id, url: `https://${customer[1]}.cloudflarestream.com/${parts[0].toLowerCase()}/watch` };
  }
  if ((host === 'watch.cloudflarestream.com' || host === 'iframe.videodelivery.net' || host === 'videodelivery.net') && parts[0] && uid.test(parts[0])) {
    const id = parts[0].toLowerCase();
    return { provider: 'CLOUDFLARE', id, url: `https://watch.cloudflarestream.com/${id}` };
  }
  return null;
}

function youtube(id: string): ParsedEmbed {
  return { provider: 'YOUTUBE', id, url: `https://www.youtube.com/watch?v=${id}` };
}

/** Recognises Instagram post, reel and TV URLs (`instagram.com/p/...`, `/reel/...`, `/tv/...`). */
export function parseInstagramUrl(raw: string): ParsedEmbed | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host !== 'instagram.com' && host !== 'instagr.am') return null;
  const parts = u.pathname.split('/').filter(Boolean);
  const kind = parts[0]?.toLowerCase();
  const code = parts[1];
  if (!kind || !code || !['p', 'reel', 'reels', 'tv'].includes(kind) || !/^[A-Za-z0-9_-]{4,64}$/.test(code)) return null;
  const normalizedKind = kind === 'reels' ? 'reel' : kind;
  return {
    provider: 'INSTAGRAM',
    id: `${normalizedKind}/${code}`,
    url: `https://www.instagram.com/${normalizedKind}/${code}/`,
  };
}

/** The address to put in an <iframe> (privacy-friendly YouTube domain). */
export function embedUrl(provider: string | null, id: string | null): string | null {
  if (!provider || !id) return null;
  if (provider === 'YOUTUBE') return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
  if (provider === 'INSTAGRAM') return `https://www.instagram.com/${id}/embed/`;
  if (provider === 'VIMEO') {
    const [vid, hash] = id.split(':');
    return `https://player.vimeo.com/video/${vid}${hash ? `?h=${hash}` : ''}`;
  }
  if (provider === 'CLOUDFLARE') {
    const [a, b] = id.split('/');
    return b ? `https://${a}.cloudflarestream.com/${b}/iframe` : `https://iframe.videodelivery.net/${a}`;
  }
  return null;
}

/** A still image for the video card, where the provider offers one without an API call. */
export function videoThumbnail(provider: string | null, id: string | null): string | null {
  if (!provider || !id) return null;
  if (provider === 'YOUTUBE') return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  if (provider === 'CLOUDFLARE') {
    const [a, b] = id.split('/');
    return b ? `https://${a}.cloudflarestream.com/${b}/thumbnails/thumbnail.jpg` : `https://videodelivery.net/${a}/thumbnails/thumbnail.jpg`;
  }
  return null;
}

// ------------------------------------------------------------------------------------------------
// Text
// ------------------------------------------------------------------------------------------------

/** "Start Line 2027!" -> "start-line-2027". Never empty (falls back to "item"). */
export function slugify(text: string, max = 90): string {
  const s = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s || 'item';
}

/** "101, 2045 ;B-77" -> ["101", "2045", "B-77"]: trimmed, upper-cased, de-duplicated, at most 50. */
export function normalizeBibs(input: string | string[] | null | undefined): string[] {
  const raw = Array.isArray(input) ? input : (input ?? '').split(/[\s,;|]+/);
  const out: string[] = [];
  for (const b of raw) {
    const v = b.trim().toUpperCase();
    if (v && /^[A-Z0-9-]{1,12}$/.test(v) && !out.includes(v)) out.push(v);
    if (out.length >= 50) break;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Results
// ------------------------------------------------------------------------------------------------

export const RESULT_STATUSES = ['FINISHED', 'DNF', 'DNS', 'DSQ'] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];

/**
 * Race time to seconds. Accepts "1:02:03", "62:03", "01:02:03.4" (tenths dropped), or plain seconds "3723".
 * Returns null for empty input and NaN for anything unreadable.
 */
export function parseRaceTime(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isInteger(input) && input >= 0 && input < 86_400 ? input : Number.NaN;
  const s = input.trim();
  if (!s) return null;
  if (/^\d{1,5}$/.test(s)) {
    const n = Number(s);
    return n < 86_400 ? n : Number.NaN;
  }
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?$/.exec(s);
  if (!m) return Number.NaN;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec > 59 || (m[1] && min > 59)) return Number.NaN;
  const total = h * 3600 + min * 60 + sec;
  return total < 86_400 ? total : Number.NaN;
}

/** 3723 -> "1:02:03" (always h:mm:ss). */
export function formatRaceTime(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Standard age groups (by age on race day), combined with gender: "M 35-44", "F 18-34", "Open 65+". */
export function ageCategoryFor(gender: string | null | undefined, age: number | null | undefined): string | null {
  if (age === null || age === undefined || !Number.isFinite(age)) return null;
  const band = age < 18 ? 'U18' : age < 35 ? '18-34' : age < 45 ? '35-44' : age < 55 ? '45-54' : age < 65 ? '55-64' : '65+';
  const g = (gender ?? '').trim().toUpperCase();
  const prefix = g.startsWith('M') ? 'M' : g.startsWith('F') ? 'F' : 'Open';
  return `${prefix} ${band}`;
}

export interface RankInput {
  id: string;
  status: string;
  gunTimeSeconds: number | null;
  netTimeSeconds: number | null;
  gender: string | null;
  ageCategory: string | null;
}

export interface RankOutput {
  id: string;
  overallRank: number | null;
  genderRank: number | null;
  categoryRank: number | null;
}

/**
 * Ranks finishers by chip (net) time, falling back to gun time, ties broken by gun time. Equal times share a
 * rank (1, 2, 2, 4). Only FINISHED entries with a time are ranked; everyone else gets null.
 */
export function computeRanks(rows: RankInput[]): RankOutput[] {
  const timeOf = (r: RankInput) => r.netTimeSeconds ?? r.gunTimeSeconds;
  const finishers = rows
    .filter((r) => r.status === 'FINISHED' && timeOf(r) !== null)
    .sort((a, b) => timeOf(a)! - timeOf(b)! || (a.gunTimeSeconds ?? Infinity) - (b.gunTimeSeconds ?? Infinity) || a.id.localeCompare(b.id));
  const ranks = new Map<string, RankOutput>(rows.map((r) => [r.id, { id: r.id, overallRank: null, genderRank: null, categoryRank: null }]));

  const assign = (group: RankInput[], field: 'overallRank' | 'genderRank' | 'categoryRank') => {
    let prevTime: number | null = null;
    let prevRank = 0;
    group.forEach((r, i) => {
      const t = timeOf(r)!;
      const rank = prevTime !== null && t === prevTime ? prevRank : i + 1;
      ranks.get(r.id)![field] = rank;
      prevTime = t;
      prevRank = rank;
    });
  };

  assign(finishers, 'overallRank');
  const byKey = (key: (r: RankInput) => string | null) => {
    const groups = new Map<string, RankInput[]>();
    for (const r of finishers) {
      const k = key(r);
      if (!k) continue;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.values()];
  };
  for (const g of byKey((r) => (r.gender ? r.gender.trim().toUpperCase() : null))) assign(g, 'genderRank');
  for (const g of byKey((r) => r.ageCategory)) assign(g, 'categoryRank');
  return rows.map((r) => ranks.get(r.id)!);
}
