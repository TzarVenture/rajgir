"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiChatReportAction } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Records a moderator's decision on a reported chat. Staff-only: the NestJS API checks the signed-in role on
 * every call (this action only forwards the request as the signed-in user).
 */
export async function resolveChatReportAction(
  id: string,
  payload: { status: "RESOLVED" | "UNDER_REVIEW" | "DISMISSED"; actionTaken: ApiChatReportAction; adminNotes?: string },
): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: "Your session has ended. Please sign in again." };
  const res = await api.admin.resolveChatReport(id, payload, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save the decision." };
  revalidatePath("/admin/chat-reports");
  return { success: true };
}
