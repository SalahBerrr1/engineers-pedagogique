import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculateMaxWeeklyCapacity } from "@/lib/timetable";

function isDeanAuthorized(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "N2" || role === "DEAN";
}

export async function GET(request) {
  try {
    if (!isDeanAuthorized(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

    const [
      totalStudents,
      teachers,
      totalDepartments,
      totalRooms,
      scheduledInRoomsCount,
      config,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.findMany({
        where: { role: "TEACHER" },
        select: {
          id: true,
          name: true,
          email: true,
          sessions: {
            where: { status: { not: "UNASSIGNED" } },
            select: { id: true, status: true },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.department.count(),
      prisma.room.count(),
      prisma.session.count({
        where: {
          roomId: { not: null },
          status: { in: ["DRAFT", "PUBLISHED", "TEACHER_ABSENT"] },
        },
      }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
    ]);

    const workingDaysCount =
      Array.isArray(config?.workingDays) && config.workingDays.length > 0
        ? config.workingDays.length
        : 5;

    const maxWeeklySlotsPerRoom = calculateMaxWeeklyCapacity(
      config?.startTime || "08:00",
      config?.endTime || "17:00",
      workingDaysCount,
      {
        sessionDuration: config?.sessionDuration ?? 90,
        breakDuration: config?.breakDuration ?? 10,
        lunchDuration: config?.lunchDuration ?? 60,
      }
    );

    const totalRoomCapacitySlots =
      Math.max(1, totalRooms) * Math.max(1, maxWeeklySlotsPerRoom);
    const roomUtilizationRatePct = Math.min(
      100,
      Math.round((scheduledInRoomsCount / totalRoomCapacitySlots) * 100)
    );

    let totalTeacherSessions = 0;
    let totalTeacherAbsences = 0;

    const teacherMetrics = teachers.map((teacher) => {
      const totalSessions = teacher.sessions.length;
      const absences = teacher.sessions.filter(
        (s) => s.status === "TEACHER_ABSENT"
      ).length;
      totalTeacherSessions += totalSessions;
      totalTeacherAbsences += absences;

      const absenceRatePct =
        totalSessions > 0 ? Math.round((absences / totalSessions) * 100) : 0;

      return {
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        absences,
        totalSessions,
        absenceRatePct,
      };
    });

    const teacherAbsenceRatePct =
      totalTeacherSessions > 0
        ? Math.round((totalTeacherAbsences / totalTeacherSessions) * 100)
        : 0;

    const topAbsentTeachers = [...teacherMetrics]
      .sort(
        (a, b) =>
          b.absences - a.absences ||
          b.absenceRatePct - a.absenceRatePct ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 3);

    return NextResponse.json(
      {
        roomUtilizationRatePct,
        scheduledInRoomsCount,
        totalRoomCapacitySlots,
        teacherAbsenceRatePct,
        totalTeacherAbsences,
        totalTeacherSessions,
        totalStudents,
        totalTeachers: teachers.length,
        totalDepartments,
        topAbsentTeachers,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/dean/stats error:", error);
    return NextResponse.json(
      { error: "Failed to load Dean faculty statistics." },
      { status: 500 }
    );
  }
}
