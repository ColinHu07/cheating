import { NextRequest, NextResponse } from "next/server";
import { refineDraft } from "@/lib/ai";
import type { EmailCard } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    email: EmailCard;
    draftBody: string;
    instruction: "warmer" | "shorter" | "professional" | "apology" | "custom";
    customInstruction?: string;
  };

  if (!body.email || !body.draftBody) {
    return NextResponse.json({ error: "Email and draftBody are required." }, { status: 400 });
  }

  const draft = await refineDraft({
    email: body.email,
    draftBody: body.draftBody,
    instruction: body.instruction,
    customInstruction: body.customInstruction
  });

  return NextResponse.json(draft);
}
