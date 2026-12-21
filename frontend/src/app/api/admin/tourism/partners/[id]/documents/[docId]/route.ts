import { NextRequest, NextResponse } from "next/server";
import { fetchApiFile } from "@/lib/api";
import { authContext } from "@/lib/auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Staff view of a tourism partner's verification document. The file lives in the private R2 bucket; the NestJS
 * API checks the staff role and streams it, and this handler passes the bytes through with the session's token.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!UUID.test(id) || !UUID.test(docId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const upstream = await fetchApiFile(`admin/tourism/partners/${id}/documents/${docId}`, ctx);
  if (!upstream) return NextResponse.json({ error: "We could not reach the server." }, { status: 502 });
  if (!upstream.ok) {
    const body = await upstream.json().catch(() => null);
    return NextResponse.json({ error: body?.message ?? "Could not load the document." }, { status: upstream.status });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // A PDF/image opened inline must not run anything or be framed elsewhere.
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}
