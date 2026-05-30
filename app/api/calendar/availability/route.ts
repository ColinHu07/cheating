import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAvailability } from "@/lib/calendar";

export const runtime = "nodejs";

export async function GET() {
  const cookieStore = await cookies();
  const availability = await getAvailability(cookieStore);
  return NextResponse.json(availability);
}
