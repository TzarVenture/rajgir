import { clientIpFromHeaders } from "@/lib/auth/sessionState";

/**
 * Brute-force protection for the preview password, shared by the password form (/api/preview)
 * and the one-click link (?key= / ?preview_key= in the middleware), so both count together.
 *
 * Keyed on the visitor IP our reverse proxy reports (clientIpFromHeaders: the last X-Forwarded-For
 * entry, which the client cannot choose), not the first entry, which anyone can fake.
 * In memory, per server instance.
 */
export const PREVIEW_WINDOW_MS = 15 * 60 * 1000;
export const PREVIEW_MAX_FAILURES = 8;
const MAX_TRACKED = 5_000;

const failures = new Map<string, { count: number; first: number }>();

export function previewClientKey(get: (name: string) => string | null | undefined): string {
  return clientIpFromHeaders(get) ?? "unknown";
}

export function isPreviewLimited(key: string, now: number = Date.now()): boolean {
  const entry = failures.get(key);
  if (!entry) return false;
  if (now - entry.first > PREVIEW_WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return entry.count >= PREVIEW_MAX_FAILURES;
}

export function recordPreviewFailure(key: string, now: number = Date.now()): void {
  const entry = failures.get(key);
  if (!entry || now - entry.first > PREVIEW_WINDOW_MS) {
    failures.set(key, { count: 1, first: now });
  } else {
    entry.count += 1;
  }
  if (failures.size > MAX_TRACKED) {
    const oldest = failures.keys().next().value;
    if (oldest !== undefined) failures.delete(oldest);
  }
}

export function clearPreviewFailures(key: string): void {
  failures.delete(key);
}
