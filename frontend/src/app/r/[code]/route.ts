import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { api } from "@/lib/api";
import { clientIpFromHeaders } from "@/lib/auth/sessionState";
import { REFERRAL_COOKIE, cleanReferralCode, decodeReferral, encodeReferral, referralCookieOptions, safeDestination } from "@/lib/referralCookie";

/**
 * Influencer links: /r/CODE. Counts the click, remembers the link for 30 days and sends the visitor on.
 * Whatever goes wrong, the visitor still lands on the website.
 */

/** A relative Location keeps the visitor on the address they used, also behind the reverse proxy. */
function goTo(path: string): NextResponse {
  return new NextResponse(null, {
    status: 307,
    headers: { Location: path, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

function isPrefetch(request: NextRequest): boolean {
  const purpose = `${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""}`;
  return /prefetch|prerender|preview/i.test(purpose) || request.headers.has("next-router-prefetch");
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  // The browser only guesses that the link may be opened. An error makes it ask again when the person really does.
  if (isPrefetch(request)) return new NextResponse(null, { status: 503, headers: { "Cache-Control": "no-store" } });

  const code = cleanReferralCode((await params).code);
  if (!code) return goTo("/");
  // Next.js answers HEAD with this handler; only a real visit counts.
  if (request.method !== "GET") return goTo("/");

  const visitorId = decodeReferral(request.cookies.get(REFERRAL_COOKIE)?.value)?.visitorId ?? randomUUID();
  const res = await api.referrals.click(
    { code, visitorId, userAgent: request.headers.get("user-agent")?.slice(0, 1000) || undefined },
    { clientIp: clientIpFromHeaders((name) => request.headers.get(name)) },
  );
  // Unknown code, switched off, or the influencer is not active: nothing to remember.
  if (res.statusCode === 404) return goTo("/");

  // When the API is busy the click is lost, but the sign-up can still be credited.
  const response = goTo(safeDestination(res.data?.destination));
  response.cookies.set(REFERRAL_COOKIE, encodeReferral({ code, visitorId }), referralCookieOptions);
  return response;
}
