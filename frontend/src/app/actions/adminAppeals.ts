"use server";

import { revalidatePath, updateTag } from "next/cache";
import { api, CONTENT_CACHE_TAG, type CallContext } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Decisions in the admin Appeals section. Staff-only: the NestJS API checks the signed-in role on every call;
 * these actions only forward the request as the signed-in user and refresh the console.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Decision = "approve" | "reject";

async function decide(call: (ctx: CallContext) => Promise<{ success: boolean; error?: string }>, fallback: string, publicChanged = false): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  // A decision that changes what the public website lists (e.g. a tourism package going live) refreshes it at once.
  if (publicChanged) updateTag(CONTENT_CACHE_TAG);
  revalidatePath("/admin", "layout");
  return { success: true };
}

export type AppealDecision =
  | { kind: "profile"; type: "school" | "corporate"; id: string; decision: Decision }
  | { kind: "runner-limit"; type: "team" | "corporate" | "school"; id: string; decision: Decision; amount?: number }
  | { kind: "community-limit"; userId: string; decision: Decision; amount?: number; note?: string }
  | { kind: "member-limit"; communityId: string; decision: Decision; amount?: number; note?: string }
  | { kind: "late-entry"; id: string; decision: Decision; hours?: number; note?: string }
  | { kind: "volunteer"; id: string; decision: Decision; note?: string }
  | { kind: "sponsor-offer"; id: string; decision: Decision | "discuss"; note?: string; version?: string }
  | { kind: "tourism-package"; id: string; decision: Decision; note?: string; version?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One entry point for every appeal queue, so the Appeals view handles each the same way. */
export async function reviewAppealAction(d: AppealDecision): Promise<ActionResult> {
  const note = "note" in d && typeof d.note === "string" && d.note.trim() ? d.note.trim().slice(0, 300) : undefined;
  const allowed = d.kind === "sponsor-offer" ? ["approve", "reject", "discuss"] : ["approve", "reject"];
  if (!allowed.includes(d.decision)) return { success: false, error: "Choose approve or reject." };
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
    case "volunteer":
      if (!UUID.test(d.id)) return { success: false, error: "Unknown volunteer." };
      // Only a rejection carries a note (the volunteer sees it as the reason).
      return decide(
        (ctx) => api.admin.reviewVolunteerAppeal(d.id, { decision: d.decision, ...(d.decision === "reject" && note ? { note } : {}) }, ctx),
        "Could not save the decision.",
      );
    case "sponsor-offer":
      if (!UUID.test(d.id)) return { success: false, error: "Unknown offer." };
      return decide((ctx) => api.admin.reviewSponsorOffer(d.id, { decision: d.decision, ...(note ? { note } : {}), ...(d.version ? { version: d.version } : {}) }, ctx), "Could not save the decision.");
    case "tourism-package":
      if (!UUID.test(d.id)) return { success: false, error: "Unknown package." };
      return decide((ctx) => api.tourism.reviewPackage(d.id, d.decision, note, d.version, ctx), "Could not save the decision.", true);
    default:
      return { success: false, error: "Unknown appeal type." };
  }
}
