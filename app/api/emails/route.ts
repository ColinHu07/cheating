import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getEmailFeed } from "@/lib/gmail";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const forceMock = request.nextUrl.searchParams.get("mock") === "1";
  const feed = await getEmailFeed(cookieStore, forceMock);
  return NextResponse.json(feed);
}
