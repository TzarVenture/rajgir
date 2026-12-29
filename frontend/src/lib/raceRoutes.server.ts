import { api } from "@/lib/api";
import type { ApiRaceRoute } from "@/lib/raceRoute";

/** Cache tag for the public course maps; saving or removing a route in the admin console refreshes it. */
export const RACE_ROUTES_TAG = "race-routes";

/** Course maps of the open races for the home page Route Map. Empty when the API cannot be reached. */
export async function loadRaceRoutes(): Promise<ApiRaceRoute[]> {
  const res = await api.events.routesCached(RACE_ROUTES_TAG).catch(() => null);
  return res?.success && Array.isArray(res.data) ? res.data : [];
}
