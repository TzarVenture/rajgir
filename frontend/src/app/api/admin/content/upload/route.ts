import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/chat/proxy";

/**
 * The admin console's door for file uploads (photos, videos, press-kit files, press-release covers and
 * attachments). Files are larger than server actions allow, so the browser posts here and this handler calls the
 * NestJS API as the signed-in user; the API checks the role (Super Admin), the file type (from its bytes) and size.
 *
 * This path is left out of the proxy matcher (middleware.ts) so big videos are not buffered there; the session is
 * read from the cookie here, and the browser renews an expiring session first (keepSessionAction).
 */
export const maxDuration = 300;

const MB = 1024 * 1024;
/** A little above the API's largest limit (videos, 60 MB), so the API gives the precise message. */
const MAX_BYTES = 62 * MB;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT_FIELDS = ["title", "caption", "creatorHandle", "section", "status"] as const;

/** Where each upload goes in the API. */
function endpointFor(target: string | null, id: string | null): string | null {
  const validId = id && UUID.test(id) ? id : null;
  switch (target) {
    case "album-photo":
      return validId ? `admin/content/albums/${validId}/photos` : null;
    case "video":
      return "admin/content/videos/upload";
    case "community-photo":
      return "admin/content/community/upload";
    case "press-kit":
      return "admin/content/press-kit";
    case "press-cover":
      return validId ? `admin/content/press/${validId}/cover` : null;
    case "press-attachment":
      return validId ? `admin/content/press/${validId}/attachment` : null;
    default:
      return null;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 });

  const endpoint = endpointFor(request.nextUrl.searchParams.get("target"), request.nextUrl.searchParams.get("id"));
  if (!endpoint) return NextResponse.json({ error: "Unknown upload." }, { status: 400 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES + MB) return NextResponse.json({ error: "The file is too large." }, { status: 413 });

  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file is too large." }, { status: 413 });

  const form = new FormData();
  form.set("file", file, file.name.slice(-200) || "upload");
  for (const name of TEXT_FIELDS) {
    const value = incoming?.get(name);
    if (typeof value === "string" && value.trim()) form.set(name, value.slice(0, 500));
  }

  const res = await api.adminContent.upload(endpoint, form, ctx);
  if (!res.success) {
    return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  }
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
