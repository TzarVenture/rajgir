import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * The browser's door to the profile-photo API. The Supabase token stays in the httpOnly cookie: this handler reads
 * the session and calls the NestJS API as that user.
 */
async function guard(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const ctx = await authContext();
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 }) };
  return { ctx };
}

export async function POST(request: NextRequest) {
  const checked = await guard(request);
  if (!checked.ctx) return checked.error;

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a photo to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The photo must be 2 MB or smaller." }, { status: 400 });

  const form = new FormData();
  form.set("file", file, "photo");
  const res = await api.profile.uploadAvatar(form, checked.ctx);
  if (!res.success) return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const checked = await guard(request);
  if (!checked.ctx) return checked.error;
  const res = await api.profile.removeAvatar(checked.ctx);
  if (!res.success) return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
