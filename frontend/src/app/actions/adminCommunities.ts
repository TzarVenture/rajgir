"use server";

import { revalidatePath } from "next/cache";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Staff decisions on communities. Staff-only: the NestJS API checks the signed-in role on every call
 * (these actions only forward the request as the signed-in user).
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

export async function reviewCommunityLimitAction(id: string, decision: "approve" | "reject", approvedLimit?: number): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.reviewCommunityLimit(id, { decision, ...(approvedLimit ? { approvedLimit } : {}) }, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save the decision." };
  revalidatePath("/admin/communities");
  return { success: true };
}

export async function freezeCommunityAction(id: string, frozen: boolean, reason?: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = frozen ? await api.admin.freezeCommunity(id, reason ?? "", ctx) : await api.admin.unfreezeCommunity(id, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not update the community." };
  revalidatePath("/admin/communities");
  return { success: true };
}

export async function deleteCommunityAdminAction(id: string, reason: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.deleteCommunity(id, reason, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not delete the community." };
  revalidatePath("/admin/communities");
  return { success: true };
}
