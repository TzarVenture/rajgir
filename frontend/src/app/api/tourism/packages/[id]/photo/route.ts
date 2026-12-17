import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

const MAX_BYTES = 3 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The browser's door to a tourism package photo. The session token stays in the httpOnly cookie: this handler calls
 * the NestJS API as the signed-in partner, which checks that the package is theirs.
 */
async function guard(request: NextRequest, id: string) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  if (!UUID.test(id)) return { error: NextResponse.json({ error: "Package not found." }, { status: 404 }) };
  const ctx = await authContext();
  if (!ctx) return { error: NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 }) };
  return { ctx };
}

const failed = (res: { error?: string; code?: string; statusCode?: number }) =>
  NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const checked = await guard(request, id);
  if (!checked.ctx) return checked.error;

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a photo to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The photo must be 3 MB or smaller." }, { status: 400 });

  const form = new FormData();
  form.set("file", file, "photo");
  const res = await api.tourism.uploadPackagePhoto(id, form, checked.ctx);
  if (!res.success) return failed(res);
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const checked = await guard(request, id);
  if (!checked.ctx) return checked.error;
  const res = await api.tourism.removePackagePhoto(id, checked.ctx);
  if (!res.success) return failed(res);
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
