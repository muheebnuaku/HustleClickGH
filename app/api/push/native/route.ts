export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { NATIVE_ENDPOINT_PREFIX, isExpoPushToken } from "@/lib/push";

// The phone app (mobile/) posts its Expo push token here from inside the
// signed-in WebView. Stored in PushSubscription with an "expo:" endpoint so no
// database migration is needed; lib/push.ts sends those through Expo.
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const { token, platform } = await request.json().catch(() => ({}));
  if (!isExpoPushToken(token)) return NextResponse.json({ message: "Invalid token" }, { status: 400 });
  const os = platform === "ios" || platform === "android" ? platform : "unknown";
  const endpoint = NATIVE_ENDPOINT_PREFIX + token;

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: session.user.id, endpoint, p256dh: "native", auth: os, userAgent: request.headers.get("user-agent") },
    // Same phone, different account (shared phones): follow the signed-in user.
    update: { userId: session.user.id, auth: os },
  });
  return NextResponse.json({ message: "Registered" });
}

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const { token } = await request.json().catch(() => ({}));
  if (!isExpoPushToken(token)) return NextResponse.json({ message: "Invalid token" }, { status: 400 });
  await prisma.pushSubscription.deleteMany({ where: { endpoint: NATIVE_ENDPOINT_PREFIX + token, userId: session.user.id } });
  return NextResponse.json({ message: "Removed" });
}
