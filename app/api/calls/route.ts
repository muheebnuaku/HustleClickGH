export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { nanoid } from "nanoid";
import { logActivity, getIp } from "@/lib/activity-log";

// POST: Initiator creates a call session (dialer mode - calls someone by their code)
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, offer, targetUserCode, callType } = body;

    if (!offer) {
      return NextResponse.json({ message: "offer is required" }, { status: 400 });
    }

    if (!targetUserCode) {
      return NextResponse.json({ message: "targetUserCode is required - enter the code of the person you want to call" }, { status: 400 });
    }

    // Verify the target user exists
    const targetUser = await prisma.user.findUnique({
      where: { personalCallCode: targetUserCode.toUpperCase() },
      select: { id: true, fullName: true, personalCallCode: true },
    });

    if (!targetUser) {
      return NextResponse.json({ message: "No user found with that call code" }, { status: 404 });
    }

    // Can't call yourself
    if (targetUser.id === session.user.id) {
      return NextResponse.json({ message: "You cannot call yourself" }, { status: 400 });
    }

    // Generate a unique call code for this session
    const callCode = nanoid(8).toUpperCase();

    // Clean up any previous calling/waiting sessions from this user
    await prisma.callSession.deleteMany({
      where: {
        initiatorId: session.user.id,
        status: { in: ["calling", "waiting"] },
      },
    });

    // Also clean up any stale incoming calls to the target (older than 60 seconds)
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    await prisma.callSession.deleteMany({
      where: {
        targetUserCode: targetUserCode.toUpperCase(),
        status: "calling",
        createdAt: { lt: oneMinuteAgo },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const callSession = await (prisma.callSession.create as any)({
      data: {
        callCode,
        projectId: projectId || null,
        initiatorId: session.user.id,
        targetUserCode: targetUserCode.toUpperCase(),
        offer: JSON.stringify(offer),
        status: "calling",
        callType: callType === "video" ? "video" : "audio",
      },
    });

    await logActivity({
      type: "call_start",
      userId: session.user.id,
      userName: session.user.name ?? null,
      severity: "info",
      metadata: {
        callCode,
        targetUserCode: targetUserCode.toUpperCase(),
        targetUserName: targetUser.fullName,
        projectId: projectId || null,
        callType: callType === "video" ? "video" : "audio",
      },
      ip: getIp(request),
    });

    return NextResponse.json({
      callCode: callSession.callCode,
      signalToken: callSession.id, // Realtime signaling channel name (see GET route)
      targetUserName: targetUser.fullName,
      targetUserId: targetUser.id, // the caller pings this user's Realtime channel
    });
  } catch (error) {
    console.error("Create call error:", error);
    return NextResponse.json({ message: "An error occurred" }, { status: 500 });
  }
}

// GET: Check for incoming calls OR fetch active calls for current user during page refresh recovery
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Check if requesting active calls for reconnect recovery
    const url = new URL(request.url);
    const activeOnly = url.searchParams.get("active-only") === "true";

    if (activeOnly) {
      // Return all rejoinable calls user is part of (initiator OR receiver)
      const rejoinableCalls = await prisma.callSession.findMany({
        where: {
          OR: [
            {
              initiatorId: session.user.id,
              status: { in: ["active", "reconnecting"] },
            },
            {
              receiverId: session.user.id,
              status: { in: ["active", "reconnecting"] },
            },
          ],
        },
        select: {
          callCode: true,
          status: true,
          initiatorId: true,
          receiverId: true,
          updatedAt: true,
        },
      });

      const participantIds = Array.from(new Set(
        rejoinableCalls.flatMap((call) => [call.initiatorId, call.receiverId].filter(Boolean) as string[])
      ));

      const participants = participantIds.length
        ? await prisma.user.findMany({
            where: { id: { in: participantIds } },
            select: { id: true, fullName: true },
          })
        : [];

      const userNamesById = new Map(participants.map((user) => [user.id, user.fullName || "Unknown"]));

      const calls = rejoinableCalls.map((call) => ({
        ...call,
        initiatorName: userNamesById.get(call.initiatorId) ?? "Unknown",
        receiverName: call.receiverId ? (userNamesById.get(call.receiverId) ?? "Unknown") : "Unknown",
      }));

      return NextResponse.json({
        calls,
      });
    }

    // Normal flow: Get current user's personal call code
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { personalCallCode: true },
    });

    if (!user?.personalCallCode) {
      return NextResponse.json({ incomingCall: null });
    }

    // Find any incoming call for this user (ignore calls older than 2 minutes)
    const twoMinAgo = new Date(Date.now() - 120_000);
    const incomingCall = await prisma.callSession.findFirst({
      where: {
        targetUserCode: user.personalCallCode,
        status: "calling",
        createdAt: { gt: twoMinAgo },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!incomingCall) {
      return NextResponse.json({ incomingCall: null });
    }

    // Get caller info
    const caller = await prisma.user.findUnique({
      where: { id: incomingCall.initiatorId },
      select: { fullName: true, image: true },
    });

    // Get project info if applicable
    let projectTitle = null;
    if (incomingCall.projectId) {
      const project = await prisma.dataProject.findUnique({
        where: { id: incomingCall.projectId },
        select: { title: true },
      });
      projectTitle = project?.title;
    }

    return NextResponse.json({
      incomingCall: {
        callCode: incomingCall.callCode,
        callerName: caller?.fullName || "Unknown",
        callerImage: caller?.image,
        projectId: incomingCall.projectId,
        projectTitle,
        callType: (incomingCall as Record<string, unknown>).callType as string ?? "audio",
        createdAt: incomingCall.createdAt,
      },
    });
  } catch (error) {
    console.error("Check incoming calls error:", error);
    return NextResponse.json({ message: "An error occurred" }, { status: 500 });
  }
}
