/**
 * Per-account sign-in lockout. The per-IP rate limit alone does not stop someone guessing one
 * account's password from many addresses; this counts failures per identifier instead.
 *
 * After MAX_FAILURES wrong passwords within WINDOW_MS the identifier is locked for LOCK_MS. Unknown
 * identifiers are counted the same way, so the lockout reveals nothing about which accounts exist.
 * A successful sign-in clears the counter.
 *
 * Kept in memory: it resets on restart and is per API instance. That is enough to slow online
 * guessing; a shared store (e.g. Redis) can replace it when the API runs on several instances.
 */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_LOCK_MS = 15 * 60_000;
const MAX_TRACKED = 10_000;

interface Entry {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

export class LoginLockout {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  static key(identifier: string): string {
    return identifier.trim().toLowerCase().replace(/\s+/g, '');
  }

  /** Milliseconds until the identifier may try again, or 0 when it is not locked. */
  retryAfterMs(identifier: string): number {
    const entry = this.entries.get(LoginLockout.key(identifier));
    if (!entry) return 0;
    return Math.max(0, entry.lockedUntil - this.now());
  }

  recordFailure(identifier: string): void {
    const key = LoginLockout.key(identifier);
    const now = this.now();
    let entry = this.entries.get(key);
    if (!entry || now - entry.firstFailureAt > LOGIN_WINDOW_MS) {
      entry = { failures: 0, firstFailureAt: now, lockedUntil: 0 };
    }
    entry.failures += 1;
    if (entry.failures >= LOGIN_MAX_FAILURES) {
      entry.lockedUntil = now + LOGIN_LOCK_MS;
      entry.failures = 0;
      entry.firstFailureAt = now;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.prune(now);
  }

  recordSuccess(identifier: string): void {
    this.entries.delete(LoginLockout.key(identifier));
  }

  /** Drops expired entries, and the oldest ones if the map grows too large. */
  private prune(now: number): void {
    if (this.entries.size <= MAX_TRACKED) return;
    for (const [key, entry] of this.entries) {
      if (entry.lockedUntil <= now && now - entry.firstFailureAt > LOGIN_WINDOW_MS) this.entries.delete(key);
    }
    while (this.entries.size > MAX_TRACKED) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
