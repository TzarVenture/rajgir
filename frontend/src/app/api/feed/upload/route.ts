import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { feedError } from "@/lib/feed/errors";
import { isSameOrigin } from "@/lib/chat/proxy";

/**
 * Door for photos and videos of feed posts. Videos are larger than server actions allow, so the browser posts here
 * and this handler calls the NestJS API as the signed-in member; the API checks the role (influencer), the file type
 * (from its bytes) and size.
 *
 * This path is left out of the proxy matcher (middleware.ts) so big videos are not buffered there; the session is read
 * from the cookie here, and the browser renews an expiring session first (keepSessionAction).
 */
export const maxDuration = 300;

const MB = 1024 * 1024;
/** A little above the API's largest limit (videos, 60 MB), so the API gives the precise message. */
const MAX_BYTES = 62 * MB;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  if (Number(request.headers.get("content-length") ?? "0") > MAX_BYTES + MB) {
    return NextResponse.json({ error: "The file is too large." }, { status: 413 });
  }
  const incoming = await request.formData().catch(() => null);
  const file = incoming?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file is too large." }, { status: 413 });

  const form = new FormData();
  form.set("file", file, file.name.slice(-200) || "upload");
  for (const name of ["width", "height"]) {
    const value = incoming?.get(name);
    if (typeof value === "string" && /^[1-9]\d{0,4}$/.test(value)) form.set(name, value);
  }

  const res = await api.feed.upload(form, ctx);
  if (!res.success) {
    return NextResponse.json({ error: feedError(res) }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  }
  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
