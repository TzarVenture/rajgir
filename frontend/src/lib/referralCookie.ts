import { sessionCookieOptions } from "@/lib/auth/cookie";

/**
 * Remembers for 30 days which influencer link brought a visitor here, so a sign-up can be credited to it. Set by
 * /r/CODE, read when an account is created. It holds the code and a random visitor id, nothing about the person.
 */
export const REFERRAL_COOKIE = "rajgir_ref";
export const referralCookieOptions = { ...sessionCookieOptions, maxAge: 60 * 60 * 24 * 30 };

export interface ReferralVisit {
  code: string;
  visitorId: string;
}

/** Same shape the API accepts: 4 to 24 letters, digits or dashes. */
export function cleanReferralCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/.test(code) ? code : null;
}

export const encodeReferral = ({ code, visitorId }: ReferralVisit): string => `${code}.${visitorId}`;

export function decodeReferral(raw: string | null | undefined): ReferralVisit | null {
  const [code, visitorId, ...rest] = (raw ?? "").split(".");
  const clean = cleanReferralCode(code);
  if (!clean || rest.length || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(visitorId ?? "")) return null;
  return { code: clean, visitorId };
}

/** Only a path on this website, so a link can never lead to another site. */
export const safeDestination = (path: string | null | undefined): string => (path && /^\/(?![/\\])/.test(path) ? path : "/");
