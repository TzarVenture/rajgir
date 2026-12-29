/* Pure rules of the member feed. No database, no network: everything here is unit-tested. */

export const MAX_POST_LENGTH = 3000;
export const MAX_COMMENT_LENGTH = 1250;
export const MAX_REPORT_DETAILS = 500;
export const MAX_IMAGES = 4;
export const FEED_PAGE_SIZE = 10;
export const COMMENT_PAGE_SIZE = 10;
/** An upload that never became a post is deleted after this long. */
export const UNUSED_UPLOAD_MS = 24 * 60 * 60 * 1000;

export const REPORT_REASONS = ['spam', 'harassment', 'misleading', 'inappropriate', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Trims the ends, keeps line breaks, collapses runs of blank lines and drops control characters. */
export function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * A post has text and/or ONE kind of attachment: up to 4 photos, or 1 uploaded video, or 1 video link.
 * Returns the message to show when the combination is not allowed, else null.
 */
export function postContentProblem(body: string, mediaKinds: string[], hasVideoLink: boolean): string | null {
  if (!body && mediaKinds.length === 0 && !hasVideoLink) return 'Write something or add a photo or video.';
  if (hasVideoLink && mediaKinds.length > 0) return 'Add either a video link or files, not both.';
  const videos = mediaKinds.filter((k) => k === 'VIDEO').length;
  if (videos > 0 && mediaKinds.length > 1) return 'A post can carry one video on its own, or up to 4 photos.';
  if (mediaKinds.length > MAX_IMAGES) return `A post can carry at most ${MAX_IMAGES} photos.`;
  return null;
}

export interface Cursor {
  createdAt: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(row: Cursor): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url');
}

/** Null for anything that is not a cursor this API handed out. */
export function decodeCursor(raw: string): Cursor | null {
  const [at, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(at ?? '');
  return id && UUID.test(id) && !Number.isNaN(createdAt.getTime()) ? { createdAt, id } : null;
}
