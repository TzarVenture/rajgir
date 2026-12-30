import { cookies } from "next/headers";
import type { PendingAccount } from "@/lib/auth/cookie";
import { REFERRAL_COOKIE, decodeReferral } from "@/lib/referralCookie";

/** The account part of every "create my account and register" call, with the influencer link the person came through (if any). */
export async function signupAccount({ firstName, lastName, email, mobile, password }: PendingAccount) {
  const referral = decodeReferral((await cookies()).get(REFERRAL_COOKIE)?.value);
  return { firstName, lastName, email, mobile, password, ...(referral ? { referralCode: referral.code } : {}) };
}
