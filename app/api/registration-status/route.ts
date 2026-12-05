export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getRegistrationSettings } from "@/lib/registration";

// Public: is sign-up open, and what to tell visitors when it isn't.
export async function GET() {
  const s = await getRegistrationSettings();
  return NextResponse.json({ open: s.open, message: s.open ? null : s.message });
}
