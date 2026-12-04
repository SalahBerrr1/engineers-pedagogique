import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { classifySession } from "@/lib/sessionTime";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";

function generateShortToken() {
  return crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
}

export async function POST(request) {
  try {
    const body = await request.json();
    const sessionId = Number(body.sessionId);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId is required." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { module: true, group: true, teacher: true },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    if (session.status === "TEACHER_ABSENT") {
      return NextResponse.json(
        {
          code: "TEACHER_ABSENT",
          error:
            "This session has been marked as absent. Please contact the Department Head to regularize.",
        },
        { status: 403 }
      );
    }

    // Reuse existing OPEN AttendanceSession if present so scanned records persist across QR refreshes
    const existingOpen = await prisma.attendanceSession.findFirst({
      where: { sessionId, status: "OPEN" },
      orderBy: { id: "desc" },
    });

    if (!existingOpen) {
      const now = await getServerNowInAlgiers();
      const classification = classifySession(session, now);

      if (classification === "UPCOMING_LATER") {
        return NextResponse.json(
          {
            code: "SESSION_NOT_STARTED",
            error: `This session has not started yet. It starts on ${session.day || "the scheduled day"} at ${session.time || "the scheduled time"}.`,
          },
          { status: 403 }
        );
      }

      if (
        classification === "ENDED" ||
        classification === "EARLIER_THIS_WEEK"
      ) {
        return NextResponse.json(
          {
            code: "SESSION_ENDED",
            error: "This session has already ended.",
          },
          { status: 403 }
        );
      }

      if (classification !== "IN_PROGRESS") {
        return NextResponse.json(
          {
            code: "SESSION_NOT_IN_PROGRESS",
            error: "QR generation is only allowed while the session is in progress.",
          },
          { status: 403 }
        );
      }
    }

    const token = generateShortToken();
    const expiresAt = new Date(Date.now() + 20 * 1000);

    const attendanceSession = existingOpen
      ? await prisma.attendanceSession.update({
          where: { id: existingOpen.id },
          data: { token, expiresAt },
        })
      : await prisma.attendanceSession.create({
          data: {
            sessionId,
            token,
            expiresAt,
            status: "OPEN",
          },
        });

    return NextResponse.json(
      {
        attendanceSessionId: attendanceSession.id,
        sessionId,
        token: attendanceSession.token,
        expiresAt: attendanceSession.expiresAt,
        status: attendanceSession.status,
        qrUrl: `http://localhost:3000/attend/${attendanceSession.token}`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/attendance/generate-qr error:", error);
    return NextResponse.json(
      { error: "Failed to generate attendance QR code." },
      { status: 500 }
    );
  }
}
