"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiRaceDayCheckInResult, type CallContext } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * The Google Maps link reader for the race category form (staff), runner arrivals (staff) and the runner's
 * race-day check-in. The API enforces roles, validation and the arrival rules; these forward the call and
 * refresh the pages that show the result.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string, paths: string[]): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  for (const p of paths) revalidatePath(p);
  return { success: true, data: res.data };
}

const ARRIVAL_PATHS = ["/admin/runner-arrivals"];

// ---------------------------------------------------------------- race location (staff, used by the race category form)

/** Coordinates from a pasted Google Maps link (short links too) or "lat, lng" text. Read-only. */
export async function resolveMapsLinkAction(link: string): Promise<ActionResult<{ latitude: number; longitude: number }>> {
  return call((ctx) => api.raceDay.resolveMapsLink(link, ctx), "Could not read that link.", []);
}

// ---------------------------------------------------------------- arrivals (staff)

export async function markRunnerArrivedAction(registrationId: string, note?: string): Promise<ActionResult<{ id: string }>> {
  return call((ctx) => api.raceDay.markArrival(registrationId, note?.trim() || undefined, ctx), "Could not mark the runner as arrived.", ARRIVAL_PATHS);
}

export async function updateArrivalNoteAction(id: string, note: string): Promise<ActionResult<{ id: string }>> {
  return call((ctx) => api.raceDay.updateArrival(id, note, ctx), "Could not save the note.", ARRIVAL_PATHS);
}

export async function removeArrivalAction(id: string): Promise<ActionResult<{ deleted: boolean; id: string }>> {
  return call((ctx) => api.raceDay.removeArrival(id, ctx), "Could not undo the arrival.", ARRIVAL_PATHS);
}

// ---------------------------------------------------------------- runner

export async function runnerCheckInAction(input: { registrationId: string; latitude: number; longitude: number; accuracyM?: number }): Promise<ActionResult<ApiRaceDayCheckInResult>> {
  return call((ctx) => api.raceDay.checkIn(input, ctx), "Could not check you in.", ["/dashboard/runner/check-in"]);
}
