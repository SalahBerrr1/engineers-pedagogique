import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  autoCloseAttendanceSessionIfExpired,
  reopenWronglyAutoClosedSessionIfActive,
} from "@/lib/attendance";
import { authorizeSessionTeacher } from "@/lib/attendanceAuth";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";
import {
  getAlgiersTodayBoundsUtc,
  getSessionStatus,
} from "@/lib/sessionWindow";
import { recordTeacherAbsenceIfNeeded } from "@/lib/teacherAbsenceRg14";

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

    const { startUtc, endUtc } = getAlgiersTodayBoundsUtc();

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: {
        module: true,
        group: true,
        teacher: true,
        attendanceSessions: {
          where: {
            expiresAt: { gte: startUtc, lt: endUtc },
          },
          orderBy: { id: "desc" },
        },
      },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    // Strict ownership check: only the teacher who owns the session can generate/refresh QR
    const auth = await authorizeSessionTeacher(request, session);
    if (!auth.ok) {
      return NextResponse.json(
        { code: "FORBIDDEN_NOT_SESSION_OWNER", error: auth.error },
        { status: 403 }
      );
    }

    const todayAttendanceSessions = session.attendanceSessions || [];
    const qrOpened = todayAttendanceSessions.length > 0;
    const now = await getServerNowInAlgiers();
    const win = getSessionStatus(session, now, qrOpened);

    if (!win.isToday) {
      return NextResponse.json(
        {
          code: "SESSION_NOT_TODAY",
          status: win.status,
          window: win,
          error: `QR attendance can only be generated on the scheduled day (${session.day || "today"}).`,
        },
        { status: 403 }
      );
    }

    if (win.status === "UPCOMING") {
      return NextResponse.json(
        {
          code: "SESSION_NOT_OPEN_YET",
          status: win.status,
          window: win,
          error: `Attendance window is not open yet. Opens at ${win.opensAt} (in ${win.minutesUntilOpen} min).`,
        },
        { status: 403 }
      );
    }

    if (win.status === "EXPIRED") {
      await recordTeacherAbsenceIfNeeded(session);
      return NextResponse.json(
        {
          code: "SESSION_EXPIRED",
          status: "EXPIRED",
          window: win,
          error:
            "This session has expired (more than 15 minutes after start without opening QR) and has been marked TEACHER_ABSENT.",
        },
        { status: 403 }
      );
    }

    if (win.status === "CLOSED") {
      // Auto-close any lingering OPEN attendance session using the shared helper
      const openToday = todayAttendanceSessions.find((a) => a.status === "OPEN");
      if (openToday) {
        await autoCloseAttendanceSessionIfExpired(
          { ...openToday, session },
          now
        );
      }

      return NextResponse.json(
        {
          code: "SESSION_CLOSED",
          status: "CLOSED",
          window: win,
          error: `Attendance window is closed (ended at ${win.closesAt}).`,
        },
        { status: 403 }
      );
    }

    // Allowed statuses: OPEN or LIVE
    let reusableSession =
      todayAttendanceSessions.find((a) => a.status === "OPEN") || null;

    // If today's latest attendance session was wrongly auto-closed while still LIVE/OPEN, reopen it
    if (!reusableSession && todayAttendanceSessions.length > 0) {
      const latestToday = todayAttendanceSessions[0];
      if (latestToday.status === "CLOSED") {
        const reopened = await reopenWronglyAutoClosedSessionIfActive(
          { ...latestToday, session },
          now
        );
        if (reopened) {
          reusableSession = { ...latestToday, status: "OPEN" };
        }
      }
    }

    const token = generateShortToken();
    const expiresAt = new Date(Date.now() + 20 * 1000);

    const attendanceSession = reusableSession
      ? await prisma.attendanceSession.update({
          where: { id: reusableSession.id },
          data: { token, expiresAt, status: "OPEN" },
        })
      : await prisma.attendanceSession.create({
          data: {
            sessionId,
            token,
            expiresAt,
            status: "OPEN",
          },
        });

    const updatedWin = getSessionStatus(session, now, true);

    return NextResponse.json(
      {
        attendanceSessionId: attendanceSession.id,
        sessionId,
        token: attendanceSession.token,
        expiresAt: attendanceSession.expiresAt,
        status: attendanceSession.status,
        computedStatus: updatedWin.status,
        window: updatedWin,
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
