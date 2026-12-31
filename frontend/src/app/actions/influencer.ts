"use server";

import { revalidatePath } from "next/cache";
import {
  api,
  type ApiInfluencerProfileInput,
  type ApiPayoutDetailsInput,
  type ApiReferralLinkInput,
  type ApiReferralLinkUpdate,
  type ApiSocialAccountInput,
  type CallContext,
} from "@/lib/api";
import type { ActionResult } from "@/app/actions/dashboard";
import { authContext } from "@/lib/auth/session";

/** What a signed-in influencer can do with their own profile, social accounts, referral links and payment details. The API checks every rule. */
async function mine(call: (ctx: CallContext) => Promise<{ success: boolean; error?: string }>, fallback: string): Promise<ActionResult> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: "Your session has ended. Please sign in again." };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function updateMyInfluencerProfile(input: ApiInfluencerProfileInput): Promise<ActionResult> {
  return mine((ctx) => api.influencers.updateMe(input, ctx), "We could not save your profile.");
}

export async function applyAgainAsInfluencer(): Promise<ActionResult> {
  return mine((ctx) => api.influencers.resubmit(ctx), "We could not send your application again.");
}

export async function addMySocialAccount(input: ApiSocialAccountInput): Promise<ActionResult> {
  return mine((ctx) => api.influencers.addAccount(input, ctx), "We could not add this account.");
}

export async function updateMySocialAccount(id: string, input: Partial<ApiSocialAccountInput>): Promise<ActionResult> {
  return mine((ctx) => api.influencers.updateAccount(id, input, ctx), "We could not save this account.");
}

export async function removeMySocialAccount(id: string): Promise<ActionResult> {
  return mine((ctx) => api.influencers.removeAccount(id, ctx), "We could not remove this account.");
}

export async function requestReferralAccess(note: string): Promise<ActionResult> {
  return mine((ctx) => api.influencers.requestReferrals(note.trim() || undefined, ctx), "We could not send your request.");
}

export async function createMyReferralLink(input: ApiReferralLinkInput): Promise<ActionResult> {
  return mine((ctx) => api.influencers.createLink(input, ctx), "We could not create the link.");
}

export async function updateMyReferralLink(id: string, input: ApiReferralLinkUpdate): Promise<ActionResult> {
  return mine((ctx) => api.influencers.updateLink(id, input, ctx), "We could not save the link.");
}

export async function saveMyPayoutDetails(input: ApiPayoutDetailsInput): Promise<ActionResult> {
  return mine((ctx) => api.influencers.savePayoutDetails(input, ctx), "We could not save your payment details.");
}

export async function deleteMyPayoutDetails(): Promise<ActionResult> {
  return mine((ctx) => api.influencers.deletePayoutDetails(ctx), "We could not delete your payment details.");
}

export async function deleteMyReferralLink(id: string): Promise<ActionResult> {
  return mine((ctx) => api.influencers.deleteLink(id, ctx), "We could not delete the link.");
}
