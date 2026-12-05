import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { generateWorkingTimeSlots } from "@/lib/timetable";

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    const academicYear = body?.academicYear || config?.academicYear || "2025-2026";
    const semester = body?.semester || config?.semester || "S1";
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(
      String(body?.mode || "").toUpperCase()
    )
      ? String(body.mode).toUpperCase()
      : "NORMAL";
    const departmentId = body?.department || config?.department || "Computer Science";
    const workingDays =
      Array.isArray(body?.workingDays) && body.workingDays.length > 0
        ? body.workingDays
        : config?.workingDays?.length > 0
        ? config.workingDays
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const startTime = body?.startTime || config?.startTime || "08:00";
    const endTime = body?.endTime || config?.endTime || "17:00";
    const sessionDuration = Number(
      body?.sessionDuration ?? config?.sessionDuration ?? 90
    );
    const breakDuration = Number(
      body?.breakDuration ?? config?.breakDuration ?? 10
    );
    const lunchDuration = Number(
      body?.lunchDuration ?? config?.lunchDuration ?? 60
    );

    let timeSlots = [];
    if (mode === "RAMADAN" || mode === "EXAM") {
      const customSlots = await prisma.customTimeSlot.findMany({
        where: { mode, departmentId },
        orderBy: { startTime: "asc" },
      });
      const fallback =
        mode === "RAMADAN"
          ? [
              { startTime: "08:30", endTime: "09:15" },
              { startTime: "09:20", endTime: "10:05" },
              { startTime: "10:15", endTime: "11:00" },
              { startTime: "11:05", endTime: "11:50" },
            ]
          : [
              { startTime: "08:30", endTime: "10:30" },
              { startTime: "11:00", endTime: "13:00" },
              { startTime: "14:00", endTime: "16:00" },
            ];
      const sourceSlots = customSlots.length > 0 ? customSlots : fallback;
      timeSlots = sourceSlots.map((s) => ({
        time: `${s.startTime} - ${s.endTime}`,
        is_morning: s.startTime < "12:00",
        is_late_afternoon: s.startTime >= "15:00",
      }));
    } else {
      timeSlots = generateWorkingTimeSlots(startTime, endTime, {
        sessionDuration,
        breakDuration,
        lunchDuration,
      });
    }

    if (timeSlots.length === 0) {
      return NextResponse.json(
        {
          error:
            "Working hours window is too narrow to fit a 90-minute session. Adjust Working Hours in Timetable Settings.",
        },
        { status: 400 }
      );
    }

    const timeslotMap = [];
    let slotCounter = 1;
    for (const day of workingDays) {
      for (const slot of timeSlots) {
        timeslotMap.push({
          id: slotCounter++,
          day,
          time: slot.time,
          is_morning: slot.is_morning,
          is_late_afternoon: slot.is_late_afternoon,
        });
      }
    }

    const selectedRoomIds = Array.isArray(body?.selectedRoomIds)
      ? body.selectedRoomIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : null;

    const preferences = {
      prefer_morning: body?.preferences?.preferMorning ?? true,
      minimize_gaps: body?.preferences?.minimizeGaps ?? true,
      balance_workload: body?.preferences?.balanceWorkload ?? true,
    };

    const [unassignedSessions, availableRooms, allGroups] = await Promise.all([
      prisma.session.findMany({
        where: { status: "UNASSIGNED", academicYear, semester, mode },
        include: {
          group: { select: { id: true, size: true, year: true, specialty: true } },
          module: { select: { id: true, year: true, specialty: true } },
        },
      }),
      prisma.room.findMany({
        where: {
          status: { not: "MAINTENANCE" },
          ...(selectedRoomIds && selectedRoomIds.length > 0
            ? { id: { in: selectedRoomIds } }
            : {}),
        },
        select: { id: true, code: true, capacity: true, type: true, status: true },
      }),
      prisma.group.findMany({
        select: { id: true, year: true, specialty: true, size: true },
      }),
    ]);

    if (unassignedSessions.length === 0) {
      return NextResponse.json(
        {
          error: `No UNASSIGNED sessions found for ${academicYear} (${semester}).`,
        },
        { status: 400 }
      );
    }

    if (availableRooms.length === 0) {
      return NextResponse.json(
        { error: "No available rooms found (all rooms are in maintenance)." },
        { status: 400 }
      );
    }

    const solverPayload = {
      working_days: workingDays,
      start_time: startTime,
      end_time: endTime,
      preferences,
      sessions: unassignedSessions.map((s) => {
        const year = s.group?.year ?? s.module?.year ?? 1;
        const specialty = s.group?.specialty ?? s.module?.specialty ?? "CS";
        const promoSize =
          allGroups
            .filter((g) => g.year === year && g.specialty === specialty)
            .reduce((sum, g) => sum + (g.size ?? 30), 0) || 100;

        return {
          id: s.id,
          teacher_id: s.teacherId,
          group_id: s.groupId ?? null,
          group_size: s.groupId ? s.group?.size ?? 30 : promoSize,
          type: s.type || (s.groupId ? "TD" : "CM"),
          year,
          specialty,
        };
      }),
      rooms: availableRooms.map((r) => ({
        id: r.id,
        is_maintenance: r.status === "MAINTENANCE",
        capacity: r.capacity ?? 30,
        roomType: r.type || "SMALL",
      })),
      timeslots: timeslotMap.map((t) => ({
        id: t.id,
        day: t.day,
        time: t.time,
        is_morning: t.is_morning,
        is_late_afternoon: t.is_late_afternoon,
      })),
    };

    let solverResponse;
    try {
      solverResponse = await fetch("http://host.docker.internal:5001/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(solverPayload),
      });
    } catch (networkError) {
      console.error("Python solver connection error:", networkError);
      return NextResponse.json(
        {
          error:
            "AI scheduler service is unreachable at http://host.docker.internal:5001/solve. Please ensure the Python microservice is running.",
        },
        { status: 503 }
      );
    }

    const solverContentType = solverResponse.headers.get("content-type") || "";
    if (!solverContentType.includes("application/json")) {
      return NextResponse.json(
        {
          error: `AI scheduler returned an unexpected response (HTTP ${solverResponse.status}).`,
        },
        { status: 502 }
      );
    }

    const solverData = await solverResponse.json();
    if (!solverResponse.ok || solverData.status !== "success") {
      return NextResponse.json(
        {
          error:
            solverData.message ||
            "AI scheduler could not find a conflict-free weekly schedule.",
        },
        { status: 422 }
      );
    }

    const sessionById = new Map(unassignedSessions.map((s) => [s.id, s]));
    const updates = [];

    for (const item of solverData.schedule || []) {
      const original = sessionById.get(item.session_id);
      const slot = timeslotMap.find((t) => t.id === item.timeslot_id);
      const day = item.day || slot?.day;
      const time = item.time || slot?.time;

      if (!original || !day || !time || !item.room_id) continue;

      updates.push({
        sessionId: original.id,
        teacherId: original.teacherId,
        groupId: original.groupId,
        roomId: item.room_id,
        day,
        time,
      });
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { error: "AI scheduler returned an empty schedule." },
        { status: 500 }
      );
    }

    // Backend Validation Loop: ensure no two scheduled sessions overlap for teacher or room
    const teacherSlotKeys = new Set();
    const roomSlotKeys = new Set();

    for (const u of updates) {
      const teacherKey = `${u.teacherId}-${u.day}-${u.time}`;
      const roomKey = `${u.roomId}-${u.day}-${u.time}`;

      if (teacherSlotKeys.has(teacherKey)) {
        return NextResponse.json(
          {
            error: `Schedule validation failed: Teacher ${u.teacherId} has overlapping sessions on ${u.day} at ${u.time}.`,
          },
          { status: 500 }
        );
      }

      if (roomSlotKeys.has(roomKey)) {
        return NextResponse.json(
          {
            error: `Schedule validation failed: Room ${u.roomId} has overlapping sessions on ${u.day} at ${u.time}.`,
          },
          { status: 500 }
        );
      }

      teacherSlotKeys.add(teacherKey);
      roomSlotKeys.add(roomKey);
    }

    await prisma.$transaction(
      updates.map((u) =>
        prisma.session.update({
          where: { id: u.sessionId },
          data: {
            roomId: u.roomId,
            day: u.day,
            time: u.time,
            status: "DRAFT",
          },
        })
      )
    );

    await writeAudit({
      actor,
      action: "SESSIONS_GENERATE",
      objectType: "Session",
      after: { assignedCount: updates.length, academicYear, semester, mode },
    });

    return NextResponse.json(
      {
        message: `AI successfully assigned ${updates.length} unassigned session(s) for ${academicYear} (${semester}).`,
        count: updates.length,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/sessions/generate error:", error);
    return NextResponse.json(
      { error: "Failed to schedule unassigned sessions." },
      { status: 500 }
    );
  }
}
