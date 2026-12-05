import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { calculateMaxWeeklyCapacity } from "@/lib/timetable";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N3"]);
    if (response) return response;

    const [
      savedFaculties,
      departments,
      totalStudents,
      totalTeachers,
      totalRooms,
      scheduledInRoomsCount,
      totalAttendanceRecords,
      totalAbsentRecords,
      config,
    ] = await Promise.all([
      prisma.faculty.findMany({ select: { code: true } }),
      prisma.department.findMany({ select: { id: true, facultyId: true } }),
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({ where: { role: "TEACHER" } }),
      prisma.room.count(),
      prisma.session.count({
        where: {
          roomId: { not: null },
          status: { in: ["DRAFT", "PUBLISHED", "TEACHER_ABSENT"] },
        },
      }),
      prisma.attendanceRecord.count(),
      prisma.attendanceRecord.count({ where: { status: "ABSENT" } }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
    ]);

    const facultySet = new Set([
      ...savedFaculties.map((f) => String(f.code || "").trim().toUpperCase()),
      ...departments.map((d) => String(d.facultyId || "FAC-ENG").trim().toUpperCase()),
    ].filter(Boolean));
    if (facultySet.size === 0) {
      facultySet.add("FAC-ENG");
    }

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

    const totalCapacitySlots =
      Math.max(1, totalRooms) * Math.max(1, maxWeeklySlotsPerRoom);
    const globalRoomUtilizationPct = Math.min(
      100,
      Math.round((scheduledInRoomsCount / totalCapacitySlots) * 100)
    );

    const globalAbsenceRatePct =
      totalAttendanceRecords > 0
        ? Math.round((totalAbsentRecords / totalAttendanceRecords) * 100)
        : 0;

    return NextResponse.json(
      {
        totalFaculties: facultySet.size,
        totalDepartments: departments.length,
        totalStudents,
        totalTeachers,
        globalRoomUtilizationPct,
        globalAbsenceRatePct,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/rectorate/stats error:", error);
    return NextResponse.json(
      { error: "Failed to load global Rectorate statistics." },
      { status: 500 }
    );
  }
}
