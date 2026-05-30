import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient, SESSION_COOKIE } from "@/lib/googleAuth";
import { canStoreTokens, saveTokens } from "@/lib/tokenStore";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const client = getOAuthClient();

  if (!code || !state || !client) {
    return NextResponse.json({ error: "Invalid Google OAuth callback." }, { status: 400 });
  }

  if (!canStoreTokens()) {
    return NextResponse.json({ error: "Set TOKEN_ENCRYPTION_KEY or AUTH_SECRET before connecting Gmail." }, { status: 500 });
  }

  const tokenResponse = await client.getToken(code);
  saveTokens(state, tokenResponse.tokens);

  const response = NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/?connected=gmail`);
  response.cookies.set(SESSION_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  });
  return response;
}
