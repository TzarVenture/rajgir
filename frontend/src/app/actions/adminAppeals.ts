"use server";

import { revalidatePath } from "next/cache";
import { api, type CallContext } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Decisions in the admin Appeals section. Staff-only: the NestJS API checks the signed-in role on every call;
 * these actions only forward the request as the signed-in user and refresh the console.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Decision = "approve" | "reject";

async function decide(call: (ctx: CallContext) => Promise<{ success: boolean; error?: string }>, fallback: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath("/admin", "layout");
  return { success: true };
}

export type AppealDecision =
  | { kind: "profile"; type: "school" | "corporate"; id: string; decision: Decision }
  | { kind: "runner-limit"; type: "team" | "corporate" | "school"; id: string; decision: Decision; amount?: number }
  | { kind: "community-limit"; userId: string; decision: Decision; amount?: number; note?: string }
  | { kind: "member-limit"; communityId: string; decision: Decision; amount?: number; note?: string }
  | { kind: "late-entry"; id: string; decision: Decision; hours?: number; note?: string };

/** One entry point for every appeal queue, so the Appeals view handles each the same way. */
export async function reviewAppealAction(d: AppealDecision): Promise<ActionResult> {
  const note = "note" in d && d.note?.trim() ? d.note.trim().slice(0, 300) : undefined;
  switch (d.kind) {
    case "profile":
      return decide((ctx) => api.admin.reviewApplication(d.type, d.id, d.decision, ctx), "Could not save the decision.");
    case "runner-limit":
      return decide(
        (ctx) => api.admin.reviewQuotaAppeal(d.type, d.id, { decision: d.decision, ...(d.decision === "approve" && d.amount ? { approvedQuota: d.amount } : {}) }, ctx),
        "Could not save the decision.",
      );
    case "community-limit":
      return decide(
        (ctx) => api.admin.reviewCommunityQuota(d.userId, { decision: d.decision, ...(d.decision === "approve" && d.amount ? { approvedLimit: d.amount } : {}), ...(note ? { note } : {}) }, ctx),
        "Could not save the decision.",
      );
    case "member-limit":
      return decide(
        (ctx) => api.admin.reviewCommunityLimit(d.communityId, { decision: d.decision, ...(d.decision === "approve" && d.amount ? { approvedLimit: d.amount } : {}), ...(note ? { note } : {}) }, ctx),
        "Could not save the decision.",
      );
    case "late-entry":
      return decide(
        (ctx) => api.admin.reviewRunnerAppeal(d.id, { decision: d.decision, ...(d.decision === "approve" ? { hoursValid: d.hours ?? 48 } : {}), ...(note ? { note } : {}) }, ctx),
        "Could not save the decision.",
      );
  }
}
