import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { autoCloseAttendanceSessionIfExpired } from "@/lib/attendance";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = Number(searchParams.get("sessionId"));

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId query parameter is required." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { module: true, group: true, room: true },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const studentWhere = session.groupId
      ? { role: "STUDENT", groupId: session.groupId }
      : { role: "STUDENT" };

    const [students, initialAttendance] = await Promise.all([
      prisma.user.findMany({
        where: studentWhere,
        select: { id: true, name: true, email: true, groupId: true },
        orderBy: { name: "asc" },
      }),
      prisma.attendanceSession.findFirst({
        where: { sessionId },
        include: { records: true },
        orderBy: { id: "desc" },
      }),
    ]);

    let latestAttendance = initialAttendance;
    let autoClosedNow = false;
    if (latestAttendance && latestAttendance.status === "OPEN") {
      autoClosedNow = await autoCloseAttendanceSessionIfExpired({
        ...latestAttendance,
        session,
      });
      if (autoClosedNow) {
        latestAttendance = await prisma.attendanceSession.findUnique({
          where: { id: latestAttendance.id },
          include: { records: true },
        });
      }
    }

    const autoClosed = latestAttendance
      ? latestAttendance.status === "CLOSED" &&
        (autoClosedNow ||
          latestAttendance.records.some((r) => r.mode === "AUTO"))
      : false;

    const recordByStudent = new Map(
      (latestAttendance?.records || []).map((r) => [r.studentId, r])
    );

    const enrichedStudents = students.map((student) => {
      const rec = recordByStudent.get(student.id);
      return {
        id: student.id,
        name: student.name,
        email: student.email,
        status: rec?.status || "ABSENT",
        mode: rec?.mode || null,
        scannedAt: rec?.scannedAt || null,
      };
    });

    return NextResponse.json(
      {
        session,
        attendanceSession: latestAttendance
          ? {
              id: latestAttendance.id,
              token: latestAttendance.token,
              expiresAt: latestAttendance.expiresAt,
              status: latestAttendance.status,
              autoClosed,
            }
          : null,
        students: enrichedStudents,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/attendance/live error:", error);
    return NextResponse.json(
      { error: "Failed to fetch live attendance." },
      { status: 500 }
    );
  }
}
