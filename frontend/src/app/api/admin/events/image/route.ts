import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Uploads a race category image (JPEG, PNG or WebP, up to 5 MB) to the NestJS admin API
 * and returns the stored public `{ imageUrl }`.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 });

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 400 });
  }

  const form = new FormData();
  form.set("file", file, file.name.slice(-200) || "category-image");

  const res = await api.adminContent.upload("admin/events/image", form, ctx);
  if (!res.success) {
    return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  }
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
