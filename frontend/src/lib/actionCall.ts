import type { ApiClientResponse, CallContext } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";
import type { ActionResult } from "@/app/actions/dashboard";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Runs one API call as the signed-in member. Ids are checked here because they become part of the API path. */
export async function run<T>(ids: string[], call: (ctx: CallContext) => Promise<ApiClientResponse<T>>, fallback?: string): Promise<ActionResult<T>> {
  if (!ids.every((id) => UUID.test(id))) return { success: false, error: "That item could not be found." };
  const ctx = await authContext();
  if (!ctx) return { success: false, error: FEED_ERRORS.signedOut };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: feedError(res, fallback) };
  return { success: true, data: res.data };
}
