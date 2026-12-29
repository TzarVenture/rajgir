"use server";

import { api, type ApiFeedReportReason, type ApiStatus, type ApiStatusBackground, type ApiStatusFeed, type ApiStatusViewers } from "@/lib/api";
import type { ActionResult } from "@/app/actions/dashboard";
import { run } from "@/lib/actionCall";

export async function loadStatusesAction(): Promise<ActionResult<ApiStatusFeed>> {
  return run([], (ctx) => api.statuses.list(ctx), "We couldn't load the statuses right now. Please try again in a moment.");
}

/** Text only. Photos and videos go through app/api/status/upload (too big for server actions). */
export async function createTextStatusAction(body: string, background: ApiStatusBackground): Promise<ActionResult<ApiStatus>> {
  return run([], (ctx) => api.statuses.createText({ body, background }, ctx));
}

export async function updateStatusAction(id: string, body: string, background?: ApiStatusBackground): Promise<ActionResult<ApiStatus>> {
  return run([id], (ctx) => api.statuses.update(id, { body, ...(background ? { background } : {}) }, ctx));
}

export async function deleteStatusAction(id: string): Promise<ActionResult<{ deleted: boolean }>> {
  return run([id], (ctx) => api.statuses.remove(id, ctx));
}

export async function viewStatusAction(id: string): Promise<ActionResult<{ seen: boolean }>> {
  return run([id], (ctx) => api.statuses.view(id, ctx));
}

export async function loadViewersAction(id: string): Promise<ActionResult<ApiStatusViewers>> {
  return run([id], (ctx) => api.statuses.viewers(id, ctx));
}

export async function reportStatusAction(id: string, reason: ApiFeedReportReason, details?: string): Promise<ActionResult<{ reported: boolean }>> {
  return run([id], (ctx) => api.statuses.report(id, reason, details, ctx));
}

export async function resolveStatusReportAction(id: string, action: "REMOVE" | "DISMISS"): Promise<ActionResult<{ resolved: boolean }>> {
  return run([id], (ctx) => api.statuses.resolveReport(id, action, ctx));
}
