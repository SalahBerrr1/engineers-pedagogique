import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { generateWorkingTimeSlots } from "@/lib/timetable";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const rawMode = (searchParams.get("mode") || "NORMAL").trim().toUpperCase();
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(rawMode) ? rawMode : "NORMAL";
    const rawRoomType = (searchParams.get("roomType") || "ALL").trim().toUpperCase();
    const roomType = ["ALL", "AMPHI", "SMALL", "LAB"].includes(rawRoomType)
      ? rawRoomType
      : "ALL";

    const [allRooms, sessions, config, customSlots] = await Promise.all([
      prisma.room.findMany({
        select: { id: true, code: true, type: true, capacity: true, status: true },
        orderBy: { code: "asc" },
      }),
      prisma.session.findMany({
        where: {
          mode,
          status: { not: "CANCELLED" },
          roomId: { not: null },
          day: { not: null },
          time: { not: null },
        },
        select: { id: true, roomId: true, day: true, time: true },
      }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
      mode !== "NORMAL"
        ? prisma.customTimeSlot.findMany({
            where: { mode },
            orderBy: { startTime: "asc" },
          })
        : Promise.resolve([]),
    ]);

    const filteredRooms = allRooms.filter((r) => {
      if (r.status === "MAINTENANCE") return false;
      if (roomType !== "ALL" && r.type !== roomType) return false;
      return true;
    });

    const maintenanceCount = allRooms.filter(
      (r) =>
        r.status === "MAINTENANCE" &&
        (roomType === "ALL" || r.type === roomType)
    ).length;

    const activeRoomIds = new Set(filteredRooms.map((r) => r.id));
    const totalRooms = filteredRooms.length;

    const workingDays =
      Array.isArray(config?.workingDays) && config.workingDays.length > 0
        ? config.workingDays
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

    const timeSlots =
      mode !== "NORMAL" && customSlots.length > 0
        ? Array.from(new Set(customSlots.map((s) => `${s.startTime} - ${s.endTime}`)))
        : generateWorkingTimeSlots(
            config?.startTime || "08:00",
            config?.endTime || "17:00",
            {
              sessionDuration: config?.sessionDuration ?? 90,
              breakDuration: config?.breakDuration ?? 10,
              lunchDuration: config?.lunchDuration ?? 60,
            }
          ).map((s) => s.time);

    // Map (day|time) -> Set<roomId>
    const occupiedMap = new Map();
    for (const s of sessions) {
      if (!activeRoomIds.has(s.roomId)) continue;
      const key = `${s.day}|${s.time}`;
      if (!occupiedMap.has(key)) occupiedMap.set(key, new Set());
      occupiedMap.get(key).add(s.roomId);
    }

    const cells = [];
    let sumPct = 0;
    let peakCell = null;
    let quietestCell = null;

    for (const slot of timeSlots) {
      for (const day of workingDays) {
        const key = `${day}|${slot}`;
        const busySet = occupiedMap.get(key) || new Set();
        const occupiedCount = busySet.size;
        const freeCount = Math.max(0, totalRooms - occupiedCount);
        const occupancyPct =
          totalRooms > 0 ? Math.round((occupiedCount / totalRooms) * 100) : 0;

        const freeRoomCodes = filteredRooms
          .filter((r) => !busySet.has(r.id))
          .map((r) => ({ id: r.id, code: r.code, type: r.type, capacity: r.capacity }));

        const cell = {
          day,
          time: slot,
          occupiedCount,
          freeCount,
          totalRooms,
          occupancyPct,
          freeRoomCodes,
        };

        cells.push(cell);
        sumPct += occupancyPct;

        if (!peakCell || occupancyPct > peakCell.occupancyPct) {
          peakCell = cell;
        }
        if (!quietestCell || occupancyPct < quietestCell.occupancyPct) {
          quietestCell = cell;
        }
      }
    }

    const avgOccupancyPct =
      cells.length > 0 ? Math.round(sumPct / cells.length) : 0;

    return NextResponse.json(
      {
        mode,
        roomType,
        totalRooms,
        maintenanceCount,
        workingDays,
        timeSlots,
        kpis: {
          avgOccupancyPct,
          peakSlot: peakCell
            ? {
                day: peakCell.day,
                time: peakCell.time,
                occupancyPct: peakCell.occupancyPct,
              }
            : null,
          quietestSlot: quietestCell
            ? {
                day: quietestCell.day,
                time: quietestCell.time,
                occupancyPct: quietestCell.occupancyPct,
              }
            : null,
        },
        cells,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/analytics/room-heatmap error:", error);
    return NextResponse.json(
      { error: "Failed to compute room occupancy heatmap." },
      { status: 500 }
    );
  }
}
