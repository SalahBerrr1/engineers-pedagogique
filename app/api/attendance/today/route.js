import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRequestActor } from "@/lib/attendanceAuth";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";
import {
  getAlgiersTodayBoundsUtc,
  getSessionStatus,
} from "@/lib/sessionWindow";
import { recordTeacherAbsenceIfNeeded } from "@/lib/teacherAbsenceRg14";

export async function GET(request) {
  try {
    const { role, email, teacherId } = getRequestActor(request);
    if (role !== "TEACHER" && role !== "A2") {
      return NextResponse.json(
        {
          code: "FORBIDDEN",
          error: "Access denied. Only teachers (A2) can view today's attendance sessions.",
        },
        { status: 403 }
      );
    }

    let teacher = null;
    if (email) {
      teacher = await prisma.user.findUnique({
        where: { email },
        select: { id: true, name: true, email: true, role: true },
      });
    } else if (Number.isInteger(teacherId) && teacherId > 0) {
      teacher = await prisma.user.findUnique({
        where: { id: teacherId },
        select: { id: true, name: true, email: true, role: true },
      });
    }

    if (!teacher || (teacher.role !== "TEACHER" && teacher.role !== "A2")) {
      return NextResponse.json(
        {
          code: "FORBIDDEN",
          error: "Access denied. Valid teacher identity is required.",
        },
        { status: 403 }
      );
    }

    const now = await getServerNowInAlgiers();
    const { startUtc, endUtc } = getAlgiersTodayBoundsUtc();

    const todaySessions = await prisma.session.findMany({
      where: {
        teacherId: teacher.id,
        day: { equals: now.dayName, mode: "insensitive" },
        status: { notIn: ["CANCELLED", "UNASSIGNED"] },
      },
      include: {
        module: true,
        group: true,
        teacher: { select: { id: true, name: true, email: true } },
        room: true,
        attendanceSessions: {
          where: {
            expiresAt: { gte: startUtc, lt: endUtc },
          },
          select: { id: true, status: true },
          orderBy: { id: "desc" },
        },
        attendanceImports: {
          select: {
            id: true,
            fileName: true,
            createdAt: true,
            rows: { select: { status: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    const evaluated = [];

    for (const sess of todaySessions) {
      const qrOpened = (sess.attendanceSessions?.length || 0) > 0;
      const win = getSessionStatus(sess, now, qrOpened);

      let effectiveStatus = sess.status;
      if (win.status === "EXPIRED" && sess.status !== "TEACHER_ABSENT") {
        await recordTeacherAbsenceIfNeeded(sess);
        effectiveStatus = "TEACHER_ABSENT";
      }

      const latestImp = sess.attendanceImports?.[0] || null;

      evaluated.push({
        id: sess.id,
        moduleId: sess.moduleId,
        groupId: sess.groupId,
        teacherId: sess.teacherId,
        roomId: sess.roomId,
        type: sess.type,
        academicYear: sess.academicYear,
        semester: sess.semester,
        day: sess.day,
        time: sess.time,
        mode: sess.mode,
        status: effectiveStatus,
        module: sess.module,
        group: sess.group,
        teacher: sess.teacher,
        room: sess.room,
        qrOpened,
        computedStatus: win.status,
        window: win,
        latestImport: latestImp
          ? {
              id: latestImp.id,
              fileName: latestImp.fileName,
              createdAt: latestImp.createdAt,
              totalRows: latestImp.rows.length,
              presentCount: latestImp.rows.filter((r) => r.status === "PRESENT")
                .length,
              absentCount: latestImp.rows.filter((r) => r.status === "ABSENT")
                .length,
            }
          : null,
      });
    }

    evaluated.sort(
      (a, b) =>
        (a.window?.startMinutes ?? 9999) - (b.window?.startMinutes ?? 9999)
    );

    return NextResponse.json(
      {
        now,
        today: now.dayName,
        sessions: evaluated,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/attendance/today error:", error);
    return NextResponse.json(
      { error: "Failed to load today's sessions." },
      { status: 500 }
    );
  }
}
