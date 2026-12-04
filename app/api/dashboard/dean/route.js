import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function isDeanAuthorized(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "DEAN" || role === "N2";
}

function countDailySlots(startTime = "08:00", endTime = "17:00") {
  const [sh, sm] = String(startTime).split(":").map(Number);
  const [eh, em] = String(endTime).split(":").map(Number);
  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em)
  ) {
    return 5;
  }
  const totalMinutes = eh * 60 + em - (sh * 60 + sm);
  return Math.max(1, Math.floor(totalMinutes / 90));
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
      totalTeachers,
      totalAbsences,
      pendingJustifications,
      availableRoomsCount,
      scheduledSessionsCount,
      config,
      groups,
      teachingAssignments,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({ where: { role: "TEACHER" } }),
      prisma.attendanceRecord.count({
        where: {
          status: "ABSENT",
          attendanceSession: { status: "CLOSED" },
        },
      }),
      prisma.justification.count({ where: { status: "PENDING" } }),
      prisma.room.count({ where: { status: "AVAILABLE" } }),
      prisma.session.count({
        where: { status: { in: ["DRAFT", "PUBLISHED"] } },
      }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
      prisma.group.findMany({
        include: {
          _count: { select: { users: true } },
        },
      }),
      prisma.teachingAssignment.findMany({
        include: { module: true },
      }),
    ]);

    const workingDaysCount =
      Array.isArray(config?.workingDays) && config.workingDays.length > 0
        ? config.workingDays.length
        : 5;
    const slotsPerDay = countDailySlots(config?.startTime, config?.endTime);
    const totalAvailableSlots =
      Math.max(1, availableRoomsCount) * workingDaysCount * slotsPerDay;
    const roomUtilizationPct = Math.min(
      100,
      Math.round((scheduledSessionsCount / totalAvailableSlots) * 100)
    );

    // Aggregate student and teacher counts by department/specialty
    const deptMap = new Map([
      ["Computer Science", { name: "Computer Science", students: 0, teachers: new Set() }],
      ["Electronics", { name: "Electronics", students: 0, teachers: new Set() }],
      ["Mechanical Engineering", { name: "Mechanical Engineering", students: 0, teachers: new Set() }],
      ["Civil Engineering", { name: "Civil Engineering", students: 0, teachers: new Set() }],
    ]);

    const resolveDept = (specialtyOrDept) => {
      const val = String(specialtyOrDept || "").trim();
      if (!val || val === "CS" || val.toLowerCase().includes("computer")) {
        return "Computer Science";
      }
      if (val === "EE" || val.toLowerCase().includes("electron")) {
        return "Electronics";
      }
      if (val === "ME" || val.toLowerCase().includes("mechan")) {
        return "Mechanical Engineering";
      }
      if (val === "CE" || val.toLowerCase().includes("civil")) {
        return "Civil Engineering";
      }
      return val;
    };

    for (const g of groups) {
      const deptName = resolveDept(g.specialty);
      if (!deptMap.has(deptName)) {
        deptMap.set(deptName, { name: deptName, students: 0, teachers: new Set() });
      }
      deptMap.get(deptName).students += g._count?.users || 0;
    }

    for (const ta of teachingAssignments) {
      const deptName = resolveDept(
        ta.module?.departement || ta.module?.specialty
      );
      if (!deptMap.has(deptName)) {
        deptMap.set(deptName, { name: deptName, students: 0, teachers: new Set() });
      }
      deptMap.get(deptName).teachers.add(ta.teacherId);
    }

    const departments = Array.from(deptMap.values()).map((d) => ({
      name: d.name,
      students: d.students,
      teachers: d.teachers.size,
    }));

    return NextResponse.json(
      {
        semester: config?.semester || "S1",
        totalStudents,
        totalTeachers,
        totalAbsences,
        pendingJustifications,
        scheduledSessionsCount,
        totalAvailableSlots,
        roomUtilizationPct,
        departments,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/dashboard/dean error:", error);
    return NextResponse.json(
      { error: "Failed to load Dean dashboard statistics." },
      { status: 500 }
    );
  }
}
