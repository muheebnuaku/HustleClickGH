export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getRegistrationSettings, saveRegistrationSettings } from "@/lib/registration";
import { logActivity } from "@/lib/activity-log";

async function admin() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === "admin" ? session.user : null;
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  return NextResponse.json(await getRegistrationSettings());
}

// Admin: open or pause new registrations, with the message shown to visitors.
export async function PUT(request: Request) {
  const user = await admin();
  if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (typeof body.open !== "boolean") return NextResponse.json({ message: "open (true/false) is required" }, { status: 400 });
  const s = await saveRegistrationSettings({ open: body.open, message: body.message }, user.name || user.email || "admin");
  logActivity({
    type: "settings_change",
    userId: user.id,
    userName: user.name,
    severity: s.open ? "info" : "warning",
    metadata: { setting: "registration", open: s.open, message: s.open ? undefined : s.message },
  });
  return NextResponse.json(s);
}
