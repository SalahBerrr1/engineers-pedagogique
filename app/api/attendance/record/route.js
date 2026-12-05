import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeSessionTeacher } from "@/lib/attendanceAuth";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request) {
  try {
    const body = await request.json();
    const studentId = Number(body.studentId);
    const sessionId = Number(body.sessionId);
    const status = String(body.status || "").toUpperCase();
    const reason = String(body.reason || "").trim();

    if (!studentId || !sessionId || !["PRESENT", "ABSENT"].includes(status)) {
      return NextResponse.json(
        { error: "Valid studentId, sessionId, and status (PRESENT or ABSENT) are required." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    const auth = await authorizeSessionTeacher(request, session);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    let attendanceSession = await prisma.attendanceSession.findFirst({
      where: { sessionId },
      orderBy: { id: "desc" },
    });

    if (attendanceSession && attendanceSession.status === "CLOSED" && !reason) {
      return NextResponse.json(
        {
          code: "REASON_REQUIRED",
          error: "A reason is required to modify an attendance record on a closed session.",
        },
        { status: 400 }
      );
    }

    if (!attendanceSession) {
      const token = crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
      attendanceSession = await prisma.attendanceSession.create({
        data: {
          sessionId,
          token,
          expiresAt: new Date(Date.now() + 120 * 1000),
          status: "OPEN",
        },
      });
    }

    const existing = await prisma.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendanceSession.id,
          studentId,
        },
      },
    });

    const record = await prisma.attendanceRecord.upsert({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendanceSession.id,
          studentId,
        },
      },
      update: {
        status,
        mode: "MANUAL",
        scannedAt: new Date(),
      },
      create: {
        attendanceSessionId: attendanceSession.id,
        studentId,
        status,
        mode: "MANUAL",
      },
    });

    await writeAudit({
      actor: auth.actor,
      action: "ATTENDANCE_RECORD_MANUAL_UPDATE",
      objectType: "AttendanceRecord",
      objectId: record.id,
      before: existing
        ? { status: existing.status, mode: existing.mode }
        : null,
      after: {
        status: record.status,
        mode: record.mode,
        studentId,
        sessionId,
        attendanceSessionStatus: attendanceSession.status,
      },
      reason: reason || null,
    });

    return NextResponse.json(record, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/attendance/record error:", error);
    return NextResponse.json(
      { error: "Failed to update attendance record." },
      { status: 500 }
    );
  }
}
