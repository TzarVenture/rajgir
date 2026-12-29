"use server";

import { api, type ApiConnection, type ApiConnectionList, type ApiConnectionPage, type ApiRunnerCard } from "@/lib/api";
import type { ActionResult } from "@/app/actions/dashboard";
import { run } from "@/lib/actionCall";

const LISTS: ApiConnectionList[] = ["connections", "requests", "sent"];

export async function searchRunnersAction(q: string): Promise<ActionResult<{ people: ApiRunnerCard[] }>> {
  return run([], (ctx) => api.connections.search(String(q).slice(0, 80), ctx), "The search did not work. Please try again.");
}

export async function loadConnectionsAction(list: ApiConnectionList, cursor: string): Promise<ActionResult<ApiConnectionPage>> {
  if (!LISTS.includes(list)) return { success: false, error: "That list could not be found." };
  return run([], (ctx) => api.connections.list(list, cursor, ctx));
}

export async function connectAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.connect(userId, ctx));
}

/** Cancels a request that was not answered yet, or ends the connection for both. */
export async function disconnectAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.disconnect(userId, ctx));
}

export async function acceptRequestAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.accept(userId, ctx));
}

export async function declineRequestAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.decline(userId, ctx));
}

export async function blockRunnerAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.block(userId, ctx));
}

export async function unblockRunnerAction(userId: string): Promise<ActionResult<ApiConnection>> {
  return run([userId], (ctx) => api.connections.unblock(userId, ctx));
}
