"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiCommunityInput, type ApiCommunityMember, type ApiCommunityQuota } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

const SIGNED_OUT = "Your session has ended. Please sign in again.";

export type CreateCommunityInput = ApiCommunityInput;

/** Both sides of a community: the member-facing pages (/community/...) and the management panel (/dashboard/communities/...). */
const refresh = () => {
  revalidatePath("/community", "layout");
  revalidatePath("/dashboard/communities", "layout");
};

/** A team captain, or an approved school or company, creates a community (and its group chat) with picked runners. */
export async function createCommunityAction(input: CreateCommunityInput): Promise<ActionResult<{ id: string; added: number }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.create(input, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not create the community." };
  refresh();
  return { success: true, data: { id: res.data.id, added: res.data.added } };
}

type QuotaAppealInput = { requested: number; reason: string };

/** Organiser asks for, changes, or withdraws a request to own more communities. */
export async function communityQuotaAppealAction(
  op: "create" | "update" | "withdraw",
  input?: QuotaAppealInput,
): Promise<ActionResult<{ quota: ApiCommunityQuota }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res =
    op === "withdraw"
      ? await api.community.withdrawQuotaAppeal(ctx)
      : op === "update"
        ? await api.community.updateQuotaAppeal(input!, ctx)
        : await api.community.requestQuota(input!, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not save your request." };
  refresh();
  return { success: true, data: { quota: res.data } };
}

export async function requestToJoinAction(communityId: string, note: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.requestJoin(communityId, note.trim() || undefined, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not send your request." };
  refresh();
  return { success: true };
}

/** Open requests, for the owner and admins. */
export async function loadJoinRequestsAction(communityId: string): Promise<ActionResult<{ requests: import("@/lib/api").ApiJoinRequest[] }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.requests(communityId, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not load the requests." };
  return { success: true, data: { requests: res.data } };
}

/** A member leaves a community (the owner deletes it instead). */
export async function leaveCommunityAction(communityId: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.leave(communityId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not leave the community." };
  refresh();
  return { success: true };
}

/** Everyone in the community (members only). */
export async function loadMembersAction(communityId: string): Promise<ActionResult<{ members: import("@/lib/api").ApiCommunityMember[] }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.members(communityId, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not load the members." };
  return { success: true, data: { members: res.data } };
}

export async function removeMemberAction(communityId: string, userId: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.removeMember(communityId, userId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not remove this person." };
  refresh();
  return { success: true };
}

/** Owner or admin edits the group info; the owner also sets visibility and who can send messages. */
export async function updateCommunityAction(communityId: string, input: Partial<CreateCommunityInput>): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  // An empty focus must reach the API as "" so it clears the old value (undefined leaves it alone).
  const res = await api.community.update(communityId, input, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save your changes." };
  refresh();
  return { success: true };
}

export async function deleteCommunityAction(communityId: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.remove(communityId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not delete the community." };
  refresh();
  return { success: true };
}

export async function decideJoinRequestAction(requestId: string, approve: boolean): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.decide(requestId, approve, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not answer the request." };
  refresh();
  return { success: true };
}

export async function loadEligibleCommunityRunnersAction(
  communityId: string,
): Promise<ActionResult<{ runners: import("@/lib/api").ApiEligibleCommunityRunner[] }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.eligibleRunners(communityId, ctx);
  if (!res.success || !res.data) {
    return { success: false, error: res.error ?? "Could not load your registered runners." };
  }
  return { success: true, data: { runners: res.data } };
}

export async function addCommunityMembersAction(
  communityId: string,
  userIds: string[],
): Promise<ActionResult<{ added: number }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.addMembers(communityId, userIds, ctx);
  if (!res.success || !res.data) {
    return { success: false, error: res.error ?? "Could not add the selected runners." };
  }
  refresh();
  return { success: true, data: res.data };
}

/** Owner asks the organisers to raise the member limit, changes the open request, or withdraws it. */
export async function requestLimitIncreaseAction(
  communityId: string,
  requestedLimit: number,
  reason: string,
  op: "create" | "update" | "withdraw" = "create",
): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const payload = { requestedLimit, reason };
  const res =
    op === "withdraw"
      ? await api.community.withdrawLimitAppeal(communityId, ctx)
      : op === "update"
        ? await api.community.updateLimitAppeal(communityId, payload, ctx)
        : await api.community.limitAppeal(communityId, payload, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not send your request." };
  refresh();
  return { success: true };
}

/** Owner makes a member an admin, or dismisses an admin. */
export async function setMemberRoleAction(communityId: string, userId: string, role: "ADMIN" | "MEMBER"): Promise<ActionResult<{ member: ApiCommunityMember }>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.setMemberRole(communityId, userId, role, ctx);
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not change this person's role." };
  refresh();
  return { success: true, data: { member: res.data } };
}
