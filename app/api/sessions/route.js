import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const modeParam = searchParams.get("mode")?.trim().toUpperCase();

    const where = {};
    if (actor.role === "STUDENT") {
      if (actor.groupId) {
        where.OR = [
          { groupId: actor.groupId },
          actor.group
            ? {
                groupId: null,
                type: "CM",
                module: {
                  year: actor.group.year,
                  specialty: actor.group.specialty,
                },
              }
            : { groupId: null, type: "CM" },
        ];
        where.status = { in: ["PUBLISHED", "CANCELLED", "TEACHER_ABSENT"] };
      } else {
        where.groupId = -1;
      }
    } else if (actor.role === "TEACHER") {
      where.teacherId = actor.id;
    }
    if (modeParam && ["NORMAL", "RAMADAN", "EXAM"].includes(modeParam)) {
      where.mode = modeParam;
    }

    const sessions = await prisma.session.findMany({
      where,
      include: {
        module: true,
        group: true,
        teacher: true,
        room: true,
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
      orderBy: { id: "desc" },
    });

    const formatted = sessions.map((s) => {
      const latest = s.attendanceImports?.[0] || null;
      return {
        ...s,
        latestImport: latest
          ? {
              id: latest.id,
              fileName: latest.fileName,
              createdAt: latest.createdAt,
              totalRows: latest.rows.length,
              presentCount: latest.rows.filter((r) => r.status === "PRESENT")
                .length,
              absentCount: latest.rows.filter((r) => r.status === "ABSENT")
                .length,
            }
          : null,
      };
    });

    return NextResponse.json(formatted, { status: 200 });
  } catch (error) {
    console.error("GET /api/sessions error:", error);
    return NextResponse.json(
      { error: "Failed to fetch sessions from database." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const {
      module: moduleName,
      group: groupName,
      teacher: teacherName,
      room: roomCode,
      day,
      time,
      academicYear: rawAcademicYear,
      semester: rawSemester,
      mode: rawMode,
      type: rawType,
      kind: rawKind,
      moduleId: rawModuleId,
      groupId: rawGroupId,
      teacherId: rawTeacherId,
      roomId: rawRoomId,
    } = body;

    const sessionType = String(rawType || rawKind || "CM").toUpperCase();
    const sessionMode = ["NORMAL", "RAMADAN", "EXAM"].includes(
      String(rawMode || "").toUpperCase()
    )
      ? String(rawMode).toUpperCase()
      : "NORMAL";
    if (!["CM", "TD", "TP"].includes(sessionType)) {
      return NextResponse.json(
        { error: "Invalid session type. Must be CM, TD, or TP." },
        { status: 400 }
      );
    }

    const isUnassigned = !rawRoomId && !roomCode && !day && !time;
    if (!isUnassigned && (!day || !time || (!rawRoomId && !roomCode))) {
      return NextResponse.json(
        {
          error:
            "Provide Room, Day, and Time for manual scheduling, or leave all three blank to save as UNASSIGNED.",
        },
        { status: 400 }
      );
    }

    // Strict CM vs TD/TP groupId rule
    if (sessionType === "CM" && (rawGroupId !== null && rawGroupId !== undefined && rawGroupId !== "")) {
      return NextResponse.json(
        { error: "CM sessions are promotion-wide and groupId must be null." },
        { status: 400 }
      );
    }
    if ((sessionType === "TD" || sessionType === "TP") && !rawGroupId && !groupName) {
      return NextResponse.json(
        { error: `Group is required for ${sessionType} sessions.` },
        { status: 400 }
      );
    }

    // Resolve Module
    let moduleRecord = null;
    if (rawModuleId) {
      moduleRecord = await prisma.module.findUnique({
        where: { id: Number(rawModuleId) },
      });
    } else if (moduleName) {
      moduleRecord = await prisma.module.findFirst({
        where: { name: { equals: moduleName.trim(), mode: "insensitive" } },
      });
    }

    // Resolve Group (only for TD/TP)
    let groupRecord = null;
    if (sessionType !== "CM") {
      if (rawGroupId) {
        groupRecord = await prisma.group.findUnique({
          where: { id: Number(rawGroupId) },
        });
      } else if (groupName) {
        groupRecord = await prisma.group.findFirst({
          where: { name: { equals: groupName.trim(), mode: "insensitive" } },
        });
      }
    }

    // Resolve Teacher
    let teacherRecord = null;
    if (rawTeacherId) {
      teacherRecord = await prisma.user.findUnique({
        where: { id: Number(rawTeacherId) },
      });
    } else if (teacherName) {
      teacherRecord = await prisma.user.findFirst({
        where: {
          role: "TEACHER",
          name: { equals: teacherName.trim(), mode: "insensitive" },
        },
      });
    }

    // Resolve Room
    let roomRecord = null;
    if (rawRoomId) {
      roomRecord = await prisma.room.findUnique({
        where: { id: Number(rawRoomId) },
      });
    } else if (roomCode) {
      roomRecord = await prisma.room.findFirst({
        where: { code: { equals: roomCode.trim(), mode: "insensitive" } },
      });
    }

    if (!moduleRecord || !teacherRecord || (!isUnassigned && !roomRecord)) {
      return NextResponse.json(
        { error: "Could not resolve Module, Teacher, or Room." },
        { status: 400 }
      );
    }

    if (sessionType !== "CM" && !groupRecord) {
      return NextResponse.json(
        { error: `Could not resolve Group for ${sessionType} session.` },
        { status: 400 }
      );
    }

    // Validate TeachingAssignment (CM) or GroupAssignment (TD/TP)
    if (sessionType === "CM") {
      const teachingAssignment = await prisma.teachingAssignment.findUnique({
        where: {
          teacherId_moduleId_type: {
            teacherId: teacherRecord.id,
            moduleId: moduleRecord.id,
            type: "CM",
          },
        },
      });
      if (!teachingAssignment) {
        return NextResponse.json(
          {
            error: `${teacherRecord.name} is not assigned to teach CM for ${moduleRecord.name}. Assign them in Teaching Assignments first.`,
          },
          { status: 400 }
        );
      }
    } else {
      const groupAssignment = await prisma.groupAssignment.findUnique({
        where: {
          moduleId_type_groupId: {
            moduleId: moduleRecord.id,
            type: sessionType,
            groupId: groupRecord.id,
          },
        },
      });
      if (!groupAssignment || groupAssignment.teacherId !== teacherRecord.id) {
        return NextResponse.json(
          {
            error: `${teacherRecord.name} is not assigned to ${groupRecord.name} for ${moduleRecord.name} (${sessionType}). Check Teaching Assignments.`,
          },
          { status: 400 }
        );
      }
    }

    const config = await prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } });
    const academicYear = rawAcademicYear || config?.academicYear || "2025-2026";
    const semester = rawSemester || config?.semester || "S1";

    if (isUnassigned) {
      const createdUnassigned = await prisma.session.create({
        data: {
          moduleId: moduleRecord.id,
          groupId: groupRecord ? groupRecord.id : null,
          teacherId: teacherRecord.id,
          roomId: null,
          type: sessionType,
          academicYear,
          semester,
          day: null,
          time: null,
          status: "UNASSIGNED",
        },
        include: {
          module: true,
          group: true,
          teacher: true,
          room: true,
        },
      });

      return NextResponse.json(createdUnassigned, { status: 201 });
    }

    // Rule 1: Room in MAINTENANCE
    if (roomRecord.status === "MAINTENANCE") {
      return NextResponse.json(
        { error: `Room ${roomRecord.code} is in MAINTENANCE and cannot be booked.` },
        { status: 400 }
      );
    }

    // Rule 1b: Strict Room Type Validation
    if (sessionType === "CM" && roomRecord.type !== "AMPHI") {
      return NextResponse.json(
        { error: "CM sessions must be scheduled in an AMPHI room." },
        { status: 400 }
      );
    }
    if (sessionType === "TD" && roomRecord.type !== "SMALL") {
      return NextResponse.json(
        { error: "TD sessions must be scheduled in a SMALL room." },
        { status: 400 }
      );
    }
    if (sessionType === "TP" && roomRecord.type !== "LAB") {
      return NextResponse.json(
        { error: "TP sessions must be scheduled in a LAB room." },
        { status: 400 }
      );
    }

    // Rule 2: Teacher conflict (ignore CANCELLED sessions)
    const teacherConflict = await prisma.session.findFirst({
      where: {
        teacherId: teacherRecord.id,
        day,
        time,
        status: { not: "CANCELLED" },
      },
    });
    if (teacherConflict) {
      return NextResponse.json(
        { error: `Teacher ${teacherRecord.name} is already booked on ${day} at ${time}.` },
        { status: 409 }
      );
    }

    // Rule 3: Group conflict (ignore CANCELLED sessions)
    if (groupRecord) {
      const groupConflict = await prisma.session.findFirst({
        where: {
          groupId: groupRecord.id,
          day,
          time,
          status: { not: "CANCELLED" },
        },
      });
      if (groupConflict) {
        return NextResponse.json(
          { error: `${groupRecord.name} already has a session on ${day} at ${time}.` },
          { status: 409 }
        );
      }
    }

    // Rule 4: Room conflict (ignore CANCELLED sessions)
    const roomConflict = await prisma.session.findFirst({
      where: {
        roomId: roomRecord.id,
        day,
        time,
        status: { not: "CANCELLED" },
      },
    });
    if (roomConflict) {
      return NextResponse.json(
        { error: `Room ${roomRecord.code} is already booked on ${day} at ${time}.` },
        { status: 409 }
      );
    }

    const created = await prisma.session.create({
      data: {
        moduleId: moduleRecord.id,
        groupId: groupRecord ? groupRecord.id : null,
        teacherId: teacherRecord.id,
        roomId: roomRecord.id,
        type: sessionType,
        academicYear,
        semester,
        mode: sessionMode,
        day,
        time,
        status: "DRAFT",
      },
      include: {
        module: true,
        group: true,
        teacher: true,
        room: true,
      },
    });

    await writeAudit({
      actor,
      action: "SESSION_CREATE",
      objectType: "Session",
      objectId: created.id,
      after: {
        moduleId: created.moduleId,
        groupId: created.groupId,
        teacherId: created.teacherId,
        roomId: created.roomId,
        day: created.day,
        time: created.time,
        mode: created.mode,
        status: created.status,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/sessions error:", error);
    return NextResponse.json(
      { error: "Failed to create session." },
      { status: 500 }
    );
  }
}
