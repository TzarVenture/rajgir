"use server";

import {
  api,
  type ApiClientResponse,
  type ApiFeedComment,
  type ApiFeedCommentPage,
  type ApiFeedFilter,
  type ApiFeedPage,
  type ApiFeedPost,
  type ApiFeedReportReason,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";
import type { ActionResult } from "@/app/actions/dashboard";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Runs one API call as the signed-in member. Ids are checked here because they become part of the API path. */
async function run<T>(ids: string[], call: (ctx: CallContext) => Promise<ApiClientResponse<T>>, fallback?: string): Promise<ActionResult<T>> {
  if (!ids.every((id) => UUID.test(id))) return { success: false, error: "That item could not be found." };
  const ctx = await authContext();
  if (!ctx) return { success: false, error: FEED_ERRORS.signedOut };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: feedError(res, fallback) };
  return { success: true, data: res.data };
}

export async function loadFeedAction(query: { cursor?: string; filter?: ApiFeedFilter }): Promise<ActionResult<ApiFeedPage>> {
  return run([], (ctx) => api.feed.list(query, ctx), FEED_ERRORS.feed);
}

export async function createPostAction(input: { body?: string; mediaIds?: string[]; videoUrl?: string }): Promise<ActionResult<ApiFeedPost>> {
  return run([], (ctx) => api.feed.create(input, ctx));
}

export async function updatePostAction(id: string, body: string): Promise<ActionResult<ApiFeedPost>> {
  return run([id], (ctx) => api.feed.update(id, body, ctx));
}

export async function deletePostAction(id: string): Promise<ActionResult<{ deleted: boolean }>> {
  return run([id], (ctx) => api.feed.remove(id, ctx));
}

export async function discardFeedMediaAction(id: string): Promise<ActionResult<{ deleted: boolean }>> {
  return run([id], (ctx) => api.feed.discardMedia(id, ctx));
}

export async function likePostAction(id: string, liked: boolean): Promise<ActionResult<{ liked: boolean; likeCount: number }>> {
  return run([id], (ctx) => api.feed.setLike(id, liked, ctx));
}

export async function savePostAction(id: string, saved: boolean): Promise<ActionResult<{ saved: boolean }>> {
  return run([id], (ctx) => api.feed.setSave(id, saved, ctx));
}

export async function sharePostAction(id: string): Promise<ActionResult<{ shareCount: number }>> {
  return run([id], (ctx) => api.feed.share(id, ctx));
}

export async function loadCommentsAction(postId: string, parentId: string | null, cursor?: string): Promise<ActionResult<ApiFeedCommentPage>> {
  return run(
    parentId ? [postId, parentId] : [postId],
    (ctx) => (parentId ? api.feed.replies(postId, parentId, cursor, ctx) : api.feed.comments(postId, cursor, ctx)),
    FEED_ERRORS.comments,
  );
}

export async function addCommentAction(postId: string, body: string, parentId?: string): Promise<ActionResult<ApiFeedComment>> {
  return run(parentId ? [postId, parentId] : [postId], (ctx) => api.feed.addComment(postId, body, parentId, ctx));
}

export async function deleteCommentAction(commentId: string): Promise<ActionResult<{ commentCount: number }>> {
  return run([commentId], (ctx) => api.feed.deleteComment(commentId, ctx));
}

export async function reportPostAction(id: string, reason: ApiFeedReportReason, details?: string): Promise<ActionResult<{ reported: boolean }>> {
  return run([id], (ctx) => api.feed.report(id, reason, details, ctx));
}

export async function resolveFeedReportAction(id: string, action: "REMOVE" | "DISMISS"): Promise<ActionResult<{ resolved: boolean }>> {
  return run([id], (ctx) => api.feed.resolveReport(id, action, ctx));
}
