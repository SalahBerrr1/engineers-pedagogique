import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateWorkingTimeSlots } from "@/lib/timetable";

function isDean(request) {
  const role = (request.headers.get("x-user-role") || "").trim().toUpperCase();
  return role === "N2" || role === "DEAN";
}

export async function GET(request) {
  try {
    if (!isDean(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

    const [rooms, departments, attributions, sessions, config] =
      await Promise.all([
        prisma.room.findMany({ orderBy: { code: "asc" } }),
        prisma.department.findMany({ orderBy: { name: "asc" } }),
        prisma.roomAttribution.findMany({
          include: { room: { select: { id: true, status: true } } },
        }),
        prisma.session.findMany({
          where: {
            roomId: { not: null },
            day: { not: null },
            status: { in: ["DRAFT", "PUBLISHED", "TEACHER_ABSENT"] },
          },
          select: { day: true, roomId: true },
        }),
        prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
      ]);

    const totalRooms = rooms.length;
    const available = rooms.filter((r) => r.status === "AVAILABLE").length;
    const maintenance = rooms.filter((r) => r.status === "MAINTENANCE").length;

    const roomsByStatus = [
      { status: "AVAILABLE", count: available },
      { status: "MAINTENANCE", count: maintenance },
    ];

    // Rooms per department (from RoomAttribution; include all known departments)
    const deptMap = new Map();
    for (const d of departments) {
      deptMap.set(d.name, { department: d.name, count: 0, maintenance: 0 });
    }

    const attributedRoomIds = new Set();
    for (const attr of attributions) {
      const deptName = attr.departmentId || "Unassigned";
      if (!deptMap.has(deptName)) {
        deptMap.set(deptName, { department: deptName, count: 0, maintenance: 0 });
      }
      const entry = deptMap.get(deptName);
      entry.count += 1;
      if (attr.room?.status === "MAINTENANCE") {
        entry.maintenance += 1;
      }
      if (attr.roomId) attributedRoomIds.add(attr.roomId);
    }

    const unattributedRooms = rooms.filter((r) => !attributedRoomIds.has(r.id));
    if (unattributedRooms.length > 0 && deptMap.size === 0) {
      deptMap.set("Unassigned", {
        department: "Unassigned",
        count: unattributedRooms.length,
        maintenance: unattributedRooms.filter((r) => r.status === "MAINTENANCE")
          .length,
      });
    }

    const roomsPerDepartment = Array.from(deptMap.values()).sort(
      (a, b) => b.count - a.count || a.department.localeCompare(b.department)
    );

    // Occupancy by day using TimetableConfig time grid
    const workingDays =
      Array.isArray(config?.workingDays) && config.workingDays.length > 0
        ? config.workingDays
        : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

    const slots = generateWorkingTimeSlots(
      config?.startTime || "08:00",
      config?.endTime || "17:00",
      {
        sessionDuration: config?.sessionDuration ?? 90,
        breakDuration: config?.breakDuration ?? 10,
        lunchDuration: config?.lunchDuration ?? 60,
      }
    );
    const slotsPerDay = Math.max(1, slots.length);
    const totalSlotsPerDay = Math.max(1, available || totalRooms) * slotsPerDay;

    const usedByDay = new Map();
    for (const s of sessions) {
      const dayKey = String(s.day || "").trim().toLowerCase();
      usedByDay.set(dayKey, (usedByDay.get(dayKey) || 0) + 1);
    }

    const occupancyByDay = workingDays.map((day) => {
      const usedSlots = usedByDay.get(String(day).trim().toLowerCase()) || 0;
      const percent = Math.min(
        100,
        Math.round((usedSlots / totalSlotsPerDay) * 100)
      );
      return {
        day,
        usedSlots,
        totalSlots: totalSlotsPerDay,
        percent,
      };
    });

    return NextResponse.json(
      {
        kpis: {
          totalRooms,
          available,
          maintenance,
          departments: departments.length,
        },
        roomsByStatus,
        roomsPerDepartment,
        occupancyByDay,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/n2/stats error:", error);
    return NextResponse.json(
      { error: "Failed to compute N2 room analytics." },
      { status: 500 }
    );
  }
}
