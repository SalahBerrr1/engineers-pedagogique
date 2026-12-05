import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeSessionTeacher } from "@/lib/attendanceAuth";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request) {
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
    });
    if (!session) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    const auth = await authorizeSessionTeacher(request, session);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const attendanceSession = await prisma.attendanceSession.findFirst({
      where: { sessionId, status: "OPEN" },
      include: { session: true, records: true },
      orderBy: { id: "desc" },
    });

    if (!attendanceSession) {
      return NextResponse.json(
        { error: "No open attendance session found to close." },
        { status: 404 }
      );
    }

    const studentWhere = attendanceSession.session.groupId
      ? { role: "STUDENT", groupId: attendanceSession.session.groupId }
      : { role: "STUDENT" };

    const students = await prisma.user.findMany({
      where: studentWhere,
      select: { id: true },
    });

    const presentIds = new Set(
      attendanceSession.records
        .filter((r) => r.status === "PRESENT")
        .map((r) => r.studentId)
    );

    const absentStudents = students.filter((s) => !presentIds.has(s.id));

    await prisma.$transaction([
      ...absentStudents.map((s) =>
        prisma.attendanceRecord.upsert({
          where: {
            attendanceSessionId_studentId: {
              attendanceSessionId: attendanceSession.id,
              studentId: s.id,
            },
          },
          update: { status: "ABSENT", mode: "MANUAL" },
          create: {
            attendanceSessionId: attendanceSession.id,
            studentId: s.id,
            status: "ABSENT",
            mode: "MANUAL",
          },
        })
      ),
      prisma.attendanceSession.update({
        where: { id: attendanceSession.id },
        data: { status: "CLOSED" },
      }),
    ]);

    await writeAudit({
      actor: auth.actor,
      action: "ATTENDANCE_CLOSE",
      objectType: "AttendanceSession",
      objectId: attendanceSession.id,
      before: { status: "OPEN" },
      after: {
        status: "CLOSED",
        sessionId,
        presentCount: presentIds.size,
        absentCount: absentStudents.length,
      },
    });

    return NextResponse.json(
      {
        message: `Attendance session closed. ${presentIds.size} present, ${absentStudents.length} marked absent.`,
        presentCount: presentIds.size,
        absentCount: absentStudents.length,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/attendance/close error:", error);
    return NextResponse.json(
      { error: "Failed to close attendance session." },
      { status: 500 }
    );
  }
}
