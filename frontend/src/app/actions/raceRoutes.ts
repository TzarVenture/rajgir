"use server";

import { revalidatePath, updateTag } from "next/cache";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { RACE_ROUTES_TAG } from "@/lib/raceRoutes.server";
import { ROUTE_POINT_TYPES, type ApiRaceRoute, type LatLng } from "@/lib/raceRoute";

/** Admin route editor: load, save and remove a race category's course map. The API checks roles and validates. */

const SIGNED_OUT = "Your session has ended. Please sign in again.";
type Result<T> = { success: true; data: T } | { success: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh() {
  updateTag(RACE_ROUTES_TAG);
  revalidatePath("/", "layout");
}

export async function loadRaceRouteAction(categoryId: string): Promise<Result<ApiRaceRoute>> {
  if (!UUID.test(categoryId)) return { success: false, error: "Race category not found." };
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.eventRoute(categoryId, ctx);
  return res.success && res.data ? { success: true, data: res.data } : { success: false, error: res.error ?? "Could not load the route." };
}

export async function saveRaceRouteAction(
  categoryId: string,
  payload: { path?: LatLng[]; fileName?: string; points?: Array<{ id?: string; type: string; name: string; lat: number; lng: number }>; version?: string | null },
): Promise<Result<ApiRaceRoute>> {
  if (!UUID.test(categoryId)) return { success: false, error: "Race category not found." };
  if (payload.path && (payload.path.length < 2 || payload.path.length > 3000)) return { success: false, error: "The route must have between 2 and 3,000 points." };
  if (payload.points?.some((p) => !(ROUTE_POINT_TYPES as readonly string[]).includes(p.type) || !p.name.trim())) {
    return { success: false, error: "Every point needs a type and a name." };
  }
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.saveEventRoute(categoryId, payload, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not save the route." };
  refresh();
  revalidatePath("/admin", "layout");
  return { success: true, data: res.data };
}

export async function deleteRaceRouteAction(categoryId: string): Promise<Result<null>> {
  if (!UUID.test(categoryId)) return { success: false, error: "Race category not found." };
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.deleteEventRoute(categoryId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not remove the route." };
  refresh();
  revalidatePath("/admin", "layout");
  return { success: true, data: null };
}
