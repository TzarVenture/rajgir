import { NextResponse } from "next/server";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Same-origin proxy for active race categories so the homepage avoids cross-origin CORS preflights. */
export async function GET() {
  const res = await api.events.list();
  if (!res.success || !res.data) {
    return NextResponse.json([], { status: 200 });
  }
  return NextResponse.json(res.data, {
    headers: { "Cache-Control": "no-store" },
  });
}
