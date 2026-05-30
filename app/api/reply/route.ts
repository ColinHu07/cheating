import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { draftReply } from "@/lib/ai";
import { getAvailability } from "@/lib/calendar";
import type { DraftTone, EmailCard } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    email: EmailCard;
    instruction: string;
    tone?: DraftTone;
    calendarAware?: boolean;
  };

  if (!body.email || !body.instruction?.trim()) {
    return NextResponse.json({ error: "Email and instruction are required." }, { status: 400 });
  }

  const cookieStore = await cookies();
  const schedulingIntent = /\b(schedule|scheduling|meet|calendar|available|availability|free|tuesday|wednesday|thursday|friday|next week)\b/i.test(
    `${body.email.insight.intent} ${body.email.insight.ask} ${body.instruction}`
  );
  const availability = body.calendarAware && schedulingIntent ? await getAvailability(cookieStore) : undefined;
  const draft = await draftReply({
    email: body.email,
    instruction: body.instruction,
    tone: body.tone ?? "warm",
    availability
  });

  return NextResponse.json(draft);
}
