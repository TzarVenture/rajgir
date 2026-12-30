import { headers } from "next/headers";
import type { ApiReferralLink } from "@/lib/api";
import { qrDataUrl } from "@/lib/qr";

/** Address of this website as the visitor sees it, e.g. https://rajgirmarathon.com (server components only). */
async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "rajgirmarathon.com";
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `${h.get("x-forwarded-proto")?.split(",")[0].trim() ?? (local ? "http" : "https")}://${host}`;
}

/** Adds the full address and its QR code to each referral link. */
export async function withShareData(links: ApiReferralLink[]) {
  const origin = await siteOrigin();
  return Promise.all(
    links.map(async (link) => {
      const url = `${origin}/r/${link.code}`;
      return { ...link, url, qr: await qrDataUrl(url) };
    }),
  );
}
