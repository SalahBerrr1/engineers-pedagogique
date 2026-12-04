import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionAttendanceWindowState } from "@/lib/session-window";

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
          error:
            "This session has been marked as absent because you are more than 15 minutes late. Please contact the Department Head to regularize.",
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
      const windowState = getSessionAttendanceWindowState(session);

      if (
        windowState.state === "UPCOMING" ||
        windowState.state === "UPCOMING_TODAY"
      ) {
        return NextResponse.json(
          {
            error:
              "Attendance has not started yet. QR generation is only allowed on the scheduled day within 15 minutes of the start time.",
          },
          { status: 403 }
        );
      }

      if (windowState.state === "PAST") {
        return NextResponse.json(
          {
            error:
              "Attendance window expired. This session was scheduled for a previous day.",
          },
          { status: 403 }
        );
      }

      if (windowState.state === "EXPIRED") {
        if (windowState.isToday) {
          const n1User = await prisma.user.findFirst({
            where: { role: "N1" },
            select: { id: true },
            orderBy: { id: "asc" },
          });
          const teacherName = session.teacher?.name || "Unknown Teacher";
          const moduleName =
            session.module?.name || `Module #${session.moduleId}`;
          const timeLabel = session.time || "Scheduled Time";

          await prisma.$transaction([
            prisma.session.update({
              where: { id: session.id },
              data: { status: "TEACHER_ABSENT" },
            }),
            ...(n1User
              ? [
                  prisma.notification.create({
                    data: {
                      userId: n1User.id,
                      title: "Teacher Absence Detected",
                      message: `Alert: Teacher ${teacherName} missed the 15-minute roll call window for ${moduleName} at ${timeLabel}.`,
                    },
                  }),
                ]
              : []),
          ]);
        }

        return NextResponse.json(
          {
            error:
              "Attendance window expired. You are more than 15 minutes late. The session will be marked as TEACHER_ABSENT.",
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
