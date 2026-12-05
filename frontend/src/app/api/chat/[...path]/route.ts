import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { isSameOrigin, resolveChatCall } from "@/lib/chat/proxy";

/**
 * The browser's door to the chat API. The Supabase token stays in the httpOnly cookie: this handler reads the
 * session, calls the NestJS API as that user, and passes the answer back. Only calls listed in lib/chat/proxy.ts
 * get through.
 */
async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;

  const call = resolveChatCall(request.method, path, request.nextUrl.searchParams);
  if (!call) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (call.method !== "GET" && !isSameOrigin(request.headers.get("origin"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ctx = await authContext();
  if (!ctx) return NextResponse.json({ error: "Please sign in again.", code: "AUTH_REQUIRED" }, { status: 401 });

  let body: unknown;
  if (call.method === "POST") {
    body = await request.json().catch(() => ({}));
  }

  const res = await api.chat.call(call.method, call.endpoint, body, ctx);
  if (!res.success) {
    return NextResponse.json({ error: res.error, code: res.code }, { status: res.statusCode && res.statusCode >= 400 ? res.statusCode : 502 });
  }
  if (res.statusCode === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(res.data ?? null, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
