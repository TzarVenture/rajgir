"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiTrainingSessionInput } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

const SIGNED_OUT = "Your session has ended. Please sign in again.";

const refresh = () => {
  revalidatePath("/community", "layout");
  revalidatePath("/dashboard/communities", "layout");
};

export async function checkInAction(
  communityId: string,
  position: { latitude: number; longitude: number; accuracy: number },
): Promise<ActionResult<{ status: string; distanceM: number }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.checkIn(communityId, position, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not mark your attendance." };
  refresh();
  return { success: true, data: res.data };
}

export async function saveScheduleAction(communityId: string, slots: { weekday: number; start: string; end: string }[]): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.schedule(communityId, slots, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save the schedule." };
  refresh();
  return { success: true };
}

export async function addSessionAction(communityId: string, session: ApiTrainingSessionInput): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.addSession(communityId, session, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not add the session." };
  refresh();
  return { success: true };
}

export async function cancelSessionAction(communityId: string, sessionId: string, cancelled: boolean): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.cancelSession(communityId, sessionId, cancelled, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not change the session." };
  refresh();
  return { success: true };
}

export async function updateSessionAction(communityId: string, sessionId: string, session: ApiTrainingSessionInput): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.updateSession(communityId, sessionId, session, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not change the session." };
  refresh();
  return { success: true };
}

export async function deleteSessionAction(communityId: string, sessionId: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.deleteSession(communityId, sessionId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not delete the session." };
  refresh();
  return { success: true };
}

export async function markAttendanceAction(communityId: string, sessionId: string, userId: string, present: boolean, reason: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.training.mark(communityId, sessionId, userId, { present, reason }, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save the correction." };
  refresh();
  return { success: true };
}
