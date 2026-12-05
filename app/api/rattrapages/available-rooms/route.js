import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

function isRoomCompatible(roomType, sessionType) {
  if (!sessionType) return true;
  if (sessionType === "CM") return roomType === "AMPHI";
  if (sessionType === "TD") return roomType === "SMALL";
  if (sessionType === "TP") return roomType === "LAB" || roomType === "SMALL";
  return true;
}

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER", "N1"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const day = String(searchParams.get("day") || "").trim();
    const time = String(searchParams.get("time") || "").trim();
    const rawType = String(searchParams.get("type") || "").trim().toUpperCase();
    const sessionType = ["CM", "TD", "TP"].includes(rawType) ? rawType : null;
    const rawMode = String(searchParams.get("mode") || "NORMAL").trim().toUpperCase();
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(rawMode) ? rawMode : "NORMAL";
    const rawGroupId = searchParams.get("groupId");
    const groupId = rawGroupId ? Number(rawGroupId) : null;

    if (!day || !time) {
      return NextResponse.json(
        { error: "Both day and time query parameters are required." },
        { status: 400 }
      );
    }

    const [allRooms, occupiedSessions, pendingRequests] = await Promise.all([
      prisma.room.findMany({
        where: { status: "AVAILABLE" },
        select: { id: true, code: true, type: true, capacity: true, status: true },
        orderBy: { code: "asc" },
      }),
      prisma.session.findMany({
        where: {
          day,
          time,
          mode,
          status: { not: "CANCELLED" },
        },
        select: { roomId: true, teacherId: true, groupId: true },
      }),
      prisma.rattrapageRequest.findMany({
        where: {
          day,
          time,
          mode,
          status: "PENDING",
        },
        select: { roomId: true, teacherId: true, groupId: true },
      }),
    ]);

    const busyRoomIds = new Set();
    let teacherBusy = false;
    let groupBusy = false;

    for (const s of occupiedSessions) {
      if (s.roomId) busyRoomIds.add(s.roomId);
      if (actor.role === "TEACHER" && s.teacherId === actor.id) {
        teacherBusy = true;
      }
      if (groupId && s.groupId === groupId) {
        groupBusy = true;
      }
    }

    for (const req of pendingRequests) {
      if (req.roomId) busyRoomIds.add(req.roomId);
      if (actor.role === "TEACHER" && req.teacherId === actor.id) {
        teacherBusy = true;
      }
      if (groupId && req.groupId === groupId) {
        groupBusy = true;
      }
    }

    const compatibleRooms = allRooms.filter((r) =>
      isRoomCompatible(r.type, sessionType)
    );
    const freeRooms = compatibleRooms.filter((r) => !busyRoomIds.has(r.id));

    return NextResponse.json(
      {
        day,
        time,
        mode,
        type: sessionType,
        freeRooms,
        totalCompatibleRooms: compatibleRooms.length,
        teacherBusy,
        groupBusy,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/rattrapages/available-rooms error:", error);
    return NextResponse.json(
      { error: "Failed to check available rooms." },
      { status: 500 }
    );
  }
}
