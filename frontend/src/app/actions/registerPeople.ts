"use server";

import { api, type ApiInfluencerProfileInput, type ApiSocialAccountInput } from "@/lib/api";
import { authContext, clearPendingRegistration, getPendingRegistration, saveSession } from "@/lib/auth/session";
import { signupAccount } from "@/lib/auth/signupAccount";

/** Individual registrations other than runners (volunteer, influencer) and withdrawing a pending registration. */
export interface PeopleResult {
  success: boolean;
  error?: string;
  /** True when the account now has a session. False means the email must be verified first. */
  signedIn?: boolean;
}

function pick(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

export async function submitVolunteerRegistration(form: Record<string, unknown>): Promise<PeopleResult> {
  const pending = await getPendingRegistration();
  const ctx = await authContext();
  if (!ctx && !pending) return { success: false, error: "Please sign in to complete your registration." };

  const payload = pick(form, [
    "tShirtSize",
    "emergencyContactName",
    "emergencyContactPhone",
    "availability",
    "rolePreference",
    "languagesSpoken",
    "dietaryRestrictions",
    "medicalCertification",
    "waiverAgreed",
  ]);

  let res;
  let signedIn = true;
  if (pending) {
    res = await api.volunteers.registerWithAccount({
      account: await signupAccount(pending),
      registration: payload,
    });
    if (res.success && res.data) {
      await clearPendingRegistration();
      signedIn = Boolean(res.data.session);
      if (res.data.session) await saveSession(res.data.session);
    }
  } else if (ctx) {
    res = await api.volunteers.register(payload, ctx);
  } else {
    return { success: false, error: "Please sign in to complete your registration." };
  }

  if (!res.success) return { success: false, error: res.error ?? "We could not submit your application." };
  return { success: true, signedIn };
}

export async function submitInfluencerRegistration(
  form: ApiInfluencerProfileInput & { socialAccounts: ApiSocialAccountInput[] },
): Promise<PeopleResult> {
  const pending = await getPendingRegistration();
  const ctx = await authContext();
  if (!ctx && !pending) return { success: false, error: "Please sign in to complete your registration." };

  const payload = pick({ ...form }, ["stageName", "city", "country", "bio", "languages", "targetNiche", "collaborationDeliverables", "socialAccounts"]);

  let res;
  let signedIn = true;
  if (pending) {
    res = await api.influencers.registerWithAccount({
      account: await signupAccount(pending),
      registration: payload,
    });
    if (res.success && res.data) {
      await clearPendingRegistration();
      signedIn = Boolean(res.data.session);
      if (res.data.session) await saveSession(res.data.session);
    }
  } else if (ctx) {
    res = await api.influencers.register(payload, ctx);
  } else {
    return { success: false, error: "Please sign in to complete your registration." };
  }

  if (!res.success) return { success: false, error: res.error ?? "We could not submit your application." };
  return { success: true, signedIn };
}
