import { NextResponse } from "next/server";
import { googleConfigured } from "@/lib/googleAuth";
import { canStoreTokens } from "@/lib/tokenStore";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    ok: true,
    gmailConfigured: googleConfigured() && canStoreTokens(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    metaWebAppPath: "/webapp"
  });
}
