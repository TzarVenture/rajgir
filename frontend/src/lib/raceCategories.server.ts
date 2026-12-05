import { api } from "@/lib/api";
import { sortCategories, toRaceCategoryView, type PublicRaceCategory, type RaceCategoryView } from "@/lib/raceCategory";

/** Cache tag for the public category list; admin category changes revalidate it. */
export const RACE_CATEGORIES_TAG = "race-categories";

/**
 * Open race categories for public pages and registration, straight from the race_categories table
 * (GET /events). Cached briefly and refreshed immediately when an admin saves or deletes a category.
 *
 * There is deliberately no hard-coded fallback: if the API cannot be reached, `ok` is false and the
 * page says categories are unavailable, rather than showing prices or races that may be wrong.
 */
export async function loadRaceCategories(): Promise<{ ok: boolean; categories: RaceCategoryView[] }> {
  const res = await api.events.listCached(RACE_CATEGORIES_TAG).catch(() => null);
  if (!res?.success || !Array.isArray(res.data)) return { ok: false, categories: [] };
  const open = (res.data as PublicRaceCategory[]).filter((c) => c.isActive);
  return { ok: true, categories: sortCategories(open).map((c) => toRaceCategoryView(c)) };
}
