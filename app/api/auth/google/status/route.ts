import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAuthorizedClient, googleConfigured } from "@/lib/googleAuth";
import { canStoreTokens } from "@/lib/tokenStore";

export const runtime = "nodejs";

export async function GET() {
  const cookieStore = await cookies();
  const auth = await getAuthorizedClient(cookieStore);
  return NextResponse.json({
    configured: googleConfigured() && canStoreTokens(),
    connected: Boolean(auth),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)
  });
}
