import { NextResponse } from "next/server";
import { getAuthUrl, googleConfigured, newSessionId, SESSION_COOKIE } from "@/lib/googleAuth";

export const runtime = "nodejs";

export async function GET() {
  if (!googleConfigured()) {
    return NextResponse.json({ error: "Google OAuth is not configured." }, { status: 500 });
  }

  const sessionId = newSessionId();
  const url = getAuthUrl(sessionId);
  const response = NextResponse.redirect(url);
  response.cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  });
  return response;
}
