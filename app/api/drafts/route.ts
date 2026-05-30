import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { createDraft } from "@/lib/gmail";
import type { EmailCard } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    email: EmailCard;
    draftBody: string;
  };

  if (!body.email || !body.draftBody) {
    return NextResponse.json({ error: "Email and draftBody are required." }, { status: 400 });
  }

  const cookieStore = await cookies();
  const result = await createDraft(cookieStore, body.email, body.draftBody);
  return NextResponse.json(result);
}
