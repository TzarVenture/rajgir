import { NextResponse } from "next/server";
import { api } from "@/lib/api";
import type { ApiTourismPackage } from "@/lib/api";
import type { TripMenuData, TripMenuItem } from "@/lib/tripMenu";

/** Most listings the header menu needs (it shows a few per group plus the total). */
const MAX_ITEMS = 40;

/**
 * Header "Plan Your Trip" menu data: the live, approved packages that admins and tourism/hotel
 * partners published, in a compact shape. Reads the same cached public list as /tourism.
 */
export async function GET() {
  const res = await api.tourism.packages();
  if (!res.success || !res.data) {
    return NextResponse.json({ ok: false, total: 0, kindCounts: {}, items: [] } satisfies TripMenuData, { status: 200 });
  }
  const items: TripMenuItem[] = res.data.slice(0, MAX_ITEMS).map((p: ApiTourismPackage) => ({
    id: p.id,
    kind: p.kind,
    title: p.title,
    partnerName: p.partner.businessName,
    verified: p.partner.verified,
    priceInr: p.priceInr,
    unitLabel: p.unitLabel,
    featured: p.featured,
  }));
  const kindCounts: TripMenuData["kindCounts"] = {};
  for (const p of res.data) kindCounts[p.kind] = (kindCounts[p.kind] ?? 0) + 1;
  const body: TripMenuData = { ok: true, total: res.data.length, kindCounts, items };
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
}
