import { NextRequest, NextResponse } from "next/server";
import {
  PREVIEW_COOKIE,
  createPreviewToken,
  isPreviewConfigured,
  passwordMatches,
  previewCookieOptions,
} from "@/lib/previewAuth";
import { clearPreviewFailures, isPreviewLimited, previewClientKey, recordPreviewFailure } from "@/lib/previewLimiter";


export async function POST(request: NextRequest) {
  try {
    if (!isPreviewConfigured()) {
      return NextResponse.json(
        { success: false, message: "Preview access is not configured." },
        { status: 503 }
      );
    }

    const key = previewClientKey((name) => request.headers.get(name));
    if (isPreviewLimited(key)) {
      return NextResponse.json(
        { success: false, message: "Too many attempts. Please try again later." },
        { status: 429 }
      );
    }

    const { password } = await request.json();
    if (!(await passwordMatches(password))) {
      recordPreviewFailure(key);
      return NextResponse.json({ success: false, message: "Invalid preview password" }, { status: 401 });
    }

    clearPreviewFailures(key);
    const response = NextResponse.json({ success: true, message: "Preview session granted" });
    response.cookies.set(PREVIEW_COOKIE, await createPreviewToken(), previewCookieOptions());
    return response;
  } catch {
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true, message: "Preview session cleared" });
  response.cookies.delete(PREVIEW_COOKIE);
  return response;
}
