"use server";

import { revalidatePath, updateTag } from "next/cache";
import {
  CONTENT_CACHE_TAG,
  api,
  type ApiAlbumInput,
  type ApiContentStatus,
  type ApiGallerySection,
  type ApiPressInput,
  type ApiResultEntryInput,
  type ApiResultImportOutcome,
  type ApiResultImportRow,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Staff publishing for /results and /media. Each action only forwards the request as the signed-in user; the NestJS
 * API checks the role (Super Admin) and validates everything. After a change the public pages are refreshed at once.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string, adminPath: string): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  updateTag(CONTENT_CACHE_TAG);
  revalidatePath(adminPath, "layout");
  return { success: true, data: res.data };
}

/** Used by the upload helper: a server action runs through the proxy, which renews an expiring session. */
export async function keepSessionAction(): Promise<ActionResult> {
  return (await authContext()) ? { success: true } : { success: false, error: SIGNED_OUT };
}

/** Uploads go through a route handler (files are too big for server actions); this refreshes the pages after. */
export async function contentChangedAction(adminPath: string): Promise<ActionResult> {
  if (!(await authContext())) return { success: false, error: SIGNED_OUT };
  updateTag(CONTENT_CACHE_TAG);
  revalidatePath(adminPath.startsWith("/admin/") ? adminPath : "/admin", "layout");
  return { success: true };
}

// ------------------------------------------------------------------ results

export async function importResultsAction(raceId: string, rows: ApiResultImportRow[], options: { dryRun: boolean; calculateRanks: boolean }): Promise<ActionResult<ApiResultImportOutcome>> {
  return call((ctx) => api.adminContent.importResults(raceId, { rows, ...options }, ctx), "Could not import the results.", "/admin/results");
}

export async function recalculateRanksAction(raceId: string) {
  return call((ctx) => api.adminContent.recalculateRanks(raceId, ctx), "Could not work out the ranks.", "/admin/results");
}

export async function releaseResultsAction(raceId: string, action: "publish" | "unpublish", notifyRunners: boolean, note?: string) {
  return call(
    (ctx) => api.adminContent.releaseResults(raceId, { action, notifyRunners, ...(note !== undefined ? { note: note || null } : {}) }, ctx),
    action === "publish" ? "Could not publish the results." : "Could not take the results down.",
    "/admin/results",
  );
}

export async function saveResultAction(registrationNumber: string, payload: ApiResultEntryInput) {
  return call((ctx) => api.adminContent.saveResult(registrationNumber, payload, ctx), "Could not save the result.", "/admin/results");
}

export async function deleteResultAction(registrationNumber: string) {
  return call((ctx) => api.adminContent.deleteResult(registrationNumber, ctx), "Could not delete the result.", "/admin/results");
}

// ------------------------------------------------------------------ albums and items

export async function createAlbumAction(payload: ApiAlbumInput) {
  return call((ctx) => api.adminContent.createAlbum(payload, ctx), "Could not create the album.", "/admin/media");
}

export async function updateAlbumAction(id: string, payload: Partial<ApiAlbumInput> & { slug?: string; coverItemId?: string | null }) {
  return call((ctx) => api.adminContent.updateAlbum(id, payload, ctx), "Could not save the album.", "/admin/media");
}

export async function albumStatusAction(id: string, status: ApiContentStatus) {
  return call((ctx) => api.adminContent.albumStatus(id, status, ctx), "Could not change the album.", "/admin/media");
}

export async function deleteAlbumAction(id: string) {
  return call((ctx) => api.adminContent.deleteAlbum(id, ctx), "Could not delete the album.", "/admin/media");
}

export async function reorderAlbumAction(id: string, itemIds: string[]) {
  return call((ctx) => api.adminContent.reorderAlbum(id, itemIds, ctx), "Could not save the order.", "/admin/media");
}

export async function tagBibsAction(id: string, rows: Array<{ file: string; bibs: string }>) {
  return call((ctx) => api.adminContent.tagBibs(id, rows, ctx), "Could not tag the photos.", "/admin/media");
}

export async function updateItemAction(
  id: string,
  payload: { title?: string | null; caption?: string | null; creatorHandle?: string | null; bibNumbers?: string; status?: "PUBLISHED" | "HIDDEN"; section?: ApiGallerySection },
  adminPath = "/admin/media",
) {
  return call((ctx) => api.adminContent.updateItem(id, payload, ctx), "Could not save the change.", adminPath);
}

export async function deleteItemAction(id: string, adminPath = "/admin/media") {
  return call((ctx) => api.adminContent.deleteItem(id, ctx), "Could not delete it.", adminPath);
}

export async function addVideoLinkAction(payload: { url: string; title: string; caption?: string | null; section: ApiGallerySection }) {
  return call((ctx) => api.adminContent.addVideoLink(payload, ctx), "Could not add the video.", "/admin/media");
}

export async function addCommunityLinkAction(payload: {
  url: string;
  kind: "IMAGE" | "VIDEO";
  title: string;
  caption?: string | null;
  creatorHandle?: string | null;
}) {
  return call((ctx) => api.adminContent.addCommunityLink(payload, ctx), "Could not add community highlight.", "/admin/media");
}

// ------------------------------------------------------------------ press releases

export async function createPressAction(payload: ApiPressInput) {
  return call((ctx) => api.adminContent.createPress(payload, ctx), "Could not save the press release.", "/admin/press-releases");
}

export async function updatePressAction(id: string, payload: Partial<ApiPressInput>) {
  return call((ctx) => api.adminContent.updatePress(id, payload, ctx), "Could not save the press release.", "/admin/press-releases");
}

export async function pressStatusAction(id: string, status: ApiContentStatus, publishedAt?: string) {
  return call((ctx) => api.adminContent.pressStatus(id, { status, ...(publishedAt ? { publishedAt } : {}) }, ctx), "Could not change the press release.", "/admin/press-releases");
}

export async function deletePressAction(id: string) {
  return call((ctx) => api.adminContent.deletePress(id, ctx), "Could not delete the press release.", "/admin/press-releases");
}

export async function removePressFileAction(id: string, which: "cover" | "attachment") {
  return call((ctx) => api.adminContent.removePressFile(id, which, ctx), "Could not remove the file.", "/admin/press-releases");
}
