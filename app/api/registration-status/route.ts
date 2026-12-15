export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getRegistrationSettings } from "@/lib/registration";

// Public: is sign-up open, and what to tell visitors when it isn't.
export async function GET() {
  const s = await getRegistrationSettings();
  // Served from Vercel's CDN for up to a minute, so most visits don't start a function.
  return NextResponse.json(
    { open: s.open, message: s.open ? null : s.message },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
