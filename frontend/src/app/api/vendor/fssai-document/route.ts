import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * The vendor's door to the FSSAI-certificate API. The Supabase token stays in the httpOnly cookie; this handler reads
 * the session and calls the NestJS API as that vendor (which checks the role, size and real file type again).
 */
async function guard(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const ctx = await authContext();
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 }) };
  return { ctx };
}

function fail(res: { error?: string; code?: string; statusCode?: number }) {
  return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
}

export async function POST(request: NextRequest) {
  const checked = await guard(request);
  if (!checked.ctx) return checked.error;

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose your FSSAI certificate to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The certificate must be 5 MB or smaller." }, { status: 400 });

  const form = new FormData();
  form.set("file", file, "certificate");
  const res = await api.partners.uploadVendorFssai(form, checked.ctx);
  if (!res.success) return fail(res);
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const checked = await guard(request);
  if (!checked.ctx) return checked.error;
  const res = await api.partners.removeVendorFssai(checked.ctx);
  if (!res.success) return fail(res);
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
