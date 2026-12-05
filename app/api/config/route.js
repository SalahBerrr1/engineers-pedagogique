import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { generateWorkingTimeSlots } from "@/lib/timetable";

const DEFAULT_CONFIG = {
  department: "Computer Science",
  academicYear: "2025-2026",
  semester: "S1",
  workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  startTime: "08:00",
  endTime: "17:00",
  sessionDuration: 90,
  breakDuration: 10,
  lunchDuration: 60,
};

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER", "STUDENT"]);
    if (response) return response;
    let config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    if (!config) {
      config = await prisma.timetableConfig.create({
        data: DEFAULT_CONFIG,
      });
    }

    return NextResponse.json(config, { status: 200 });
  } catch (error) {
    console.error("GET /api/config error:", error);
    return NextResponse.json(
      { error: "Failed to load timetable configuration." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const {
      department,
      academicYear,
      semester,
      workingDays,
      startTime,
      endTime,
      sessionDuration: rawSessionDuration,
      breakDuration: rawBreakDuration,
      lunchDuration: rawLunchDuration,
    } = body;

    if (!Array.isArray(workingDays) || workingDays.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one working day." },
        { status: 400 }
      );
    }

    if (!startTime || !endTime || startTime >= endTime) {
      return NextResponse.json(
        { error: "Working End Time must be later than Start Time." },
        { status: 400 }
      );
    }

    const sessionDuration =
      rawSessionDuration !== undefined
        ? Number(rawSessionDuration)
        : DEFAULT_CONFIG.sessionDuration;
    const breakDuration =
      rawBreakDuration !== undefined
        ? Number(rawBreakDuration)
        : DEFAULT_CONFIG.breakDuration;
    const lunchDuration =
      rawLunchDuration !== undefined
        ? Number(rawLunchDuration)
        : DEFAULT_CONFIG.lunchDuration;

    if (!Number.isFinite(sessionDuration) || sessionDuration < 15) {
      return NextResponse.json(
        { error: "Session duration must be at least 15 minutes." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(breakDuration) || breakDuration < 0) {
      return NextResponse.json(
        { error: "Break duration cannot be negative." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(lunchDuration) || lunchDuration < 0) {
      return NextResponse.json(
        { error: "Lunch break duration cannot be negative." },
        { status: 400 }
      );
    }

    const existing = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    const data = {
      department: department || DEFAULT_CONFIG.department,
      academicYear: academicYear || DEFAULT_CONFIG.academicYear,
      semester: semester || DEFAULT_CONFIG.semester,
      workingDays,
      startTime,
      endTime,
      sessionDuration,
      breakDuration,
      lunchDuration,
    };

    const saved = existing
      ? await prisma.timetableConfig.update({
          where: { id: existing.id },
          data,
        })
      : await prisma.timetableConfig.create({ data });

    // Clear any NORMAL-mode sessions scheduled outside the new workingDays or working hours
    const validSlots = generateWorkingTimeSlots(startTime, endTime, {
      sessionDuration,
      breakDuration,
      lunchDuration,
    }).map((s) => s.time);

    const outOfRangeSessions = await prisma.session.findMany({
      where: {
        mode: "NORMAL",
        day: { not: null },
        time: { not: null },
        OR: [
          { day: { notIn: workingDays } },
          ...(validSlots.length > 0 ? [{ time: { notIn: validSlots } }] : []),
        ],
      },
      select: { id: true },
    });

    if (outOfRangeSessions.length > 0) {
      const outIds = outOfRangeSessions.map((s) => s.id);
      const attSessions = await prisma.attendanceSession.findMany({
        where: { sessionId: { in: outIds } },
        select: { id: true },
      });
      const attSessionIds = attSessions.map((a) => a.id);

      await prisma.$transaction([
        ...(attSessionIds.length > 0
          ? [
              prisma.justification.deleteMany({
                where: {
                  attendanceRecord: { attendanceSessionId: { in: attSessionIds } },
                },
              }),
              prisma.attendanceRecord.deleteMany({
                where: { attendanceSessionId: { in: attSessionIds } },
              }),
              prisma.attendanceSession.deleteMany({
                where: { id: { in: attSessionIds } },
              }),
            ]
          : []),
        prisma.attendance.deleteMany({ where: { sessionId: { in: outIds } } }),
        prisma.attendanceImportRow.deleteMany({
          where: { attendanceImport: { sessionId: { in: outIds } } },
        }),
        prisma.attendanceImport.deleteMany({ where: { sessionId: { in: outIds } } }),
        prisma.session.deleteMany({ where: { id: { in: outIds } } }),
      ]);
    }

    await writeAudit({
      actor,
      action: "TIMETABLE_CONFIG_UPDATE",
      objectType: "TimetableConfig",
      objectId: saved.id,
      before: existing || null,
      after: { ...saved, clearedOutOfRangeSessions: outOfRangeSessions.length },
    });

    return NextResponse.json(
      { ...saved, clearedOutOfRangeSessions: outOfRangeSessions.length },
      { status: 200 }
    );
  } catch (error) {
    console.error("PUT /api/config error:", error);
    return NextResponse.json(
      { error: "Failed to save timetable configuration." },
      { status: 500 }
    );
  }
}
