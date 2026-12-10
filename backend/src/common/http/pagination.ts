/** Largest page a list endpoint returns, so one request can never dump a whole table. */
export const MAX_PAGE_SIZE = 200;

/**
 * Normalises `limit` / `offset` query values: non-numbers fall back to the defaults, the page size
 * is capped at MAX_PAGE_SIZE and the offset can't be negative.
 */
export function clampPage(limit: unknown, offset: unknown, defaultLimit = 50): { limit: number; offset: number } {
  const l = Math.trunc(Number(limit));
  const o = Math.trunc(Number(offset));
  return {
    limit: Number.isFinite(l) && l > 0 ? Math.min(l, MAX_PAGE_SIZE) : defaultLimit,
    offset: Number.isFinite(o) && o > 0 ? o : 0,
  };
}
