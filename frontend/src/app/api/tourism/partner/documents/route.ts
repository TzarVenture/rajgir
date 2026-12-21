import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

const MAX_BYTES = 5 * 1024 * 1024;
const DOC_TYPES = new Set(["GST", "TRADE_LICENCE", "HOTEL_REGISTRATION", "ID_PROOF", "FIRE_NOC", "OTHER"]);

/**
 * The browser's door for a tourism partner's verification document. The session token stays in the httpOnly
 * cookie; the NestJS API checks the partner role, the file type (by its bytes) and stores it privately.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 });

  const docType = request.nextUrl.searchParams.get("type") ?? "";
  if (!DOC_TYPES.has(docType)) return NextResponse.json({ error: "Choose which document this is." }, { status: 400 });
  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file must be 5 MB or smaller." }, { status: 400 });

  const form = new FormData();
  form.set("file", file, "document");
  const res = await api.tourism.uploadPartnerDocument(docType, form, ctx);
  if (!res.success) {
    return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  }
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
