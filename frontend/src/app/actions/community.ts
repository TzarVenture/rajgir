"use server";

import { revalidatePath } from "next/cache";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

const SIGNED_OUT = "Your session has ended. Please sign in again.";

export interface CreateCommunityInput {
  name: string;
  description: string;
  city: string;
  focus?: string;
}

/** A Team Captain creates their club community (and its group chat). */
export async function createCommunityAction(input: CreateCommunityInput): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.create(input, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not create the community." };
  revalidatePath("/community");
  return { success: true };
}

export async function requestToJoinAction(communityId: string, note: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.requestJoin(communityId, note.trim() || undefined, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not send your request." };
  revalidatePath("/community");
  return { success: true };
}

/** The owner's open requests (loaded when the panel opens). */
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
  revalidatePath("/community");
  return { success: true };
}

/** The owner's member list (loaded when the panel opens). */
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
  revalidatePath("/community");
  return { success: true };
}

export async function updateCommunityAction(communityId: string, input: CreateCommunityInput): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  // An empty focus must reach the API as "" so it clears the old value.
  const res = await api.community.update(communityId, { ...input, focus: input.focus ?? "" }, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not save your changes." };
  revalidatePath("/community");
  return { success: true };
}

export async function deleteCommunityAction(communityId: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.remove(communityId, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not delete the community." };
  revalidatePath("/community");
  return { success: true };
}

export async function decideJoinRequestAction(requestId: string, approve: boolean): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.community.decide(requestId, approve, ctx);
  if (!res.success) return { success: false, error: res.error ?? "Could not answer the request." };
  revalidatePath("/community");
  return { success: true };
}
