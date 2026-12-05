import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N2"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });
    const semester =
      searchParams.get("semester")?.trim() || config?.semester || "S1";

    const rooms = await prisma.room.findMany({
      include: {
        attributions: {
          where: { semester },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { code: "asc" },
    });

    const formatted = rooms.map((room) => ({
      id: room.id,
      code: room.code,
      capacity: room.capacity,
      type: room.type,
      status: room.status,
      currentAttribution: room.attributions[0] || null,
    }));

    return NextResponse.json({ semester, rooms: formatted }, { status: 200 });
  } catch (error) {
    console.error("GET /api/rooms/attributions error:", error);
    return NextResponse.json(
      { error: "Failed to load room attributions." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N2"]);
    if (response) return response;

    const body = await request.json();
    const roomId = Number(body.roomId);
    const departmentId = String(body.departmentId || "").trim();

    if (!Number.isInteger(roomId) || roomId <= 0 || !departmentId) {
      return NextResponse.json(
        { error: "Valid roomId and departmentId are required." },
        { status: 400 }
      );
    }

    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });
    const semester =
      String(body.semester || "").trim() || config?.semester || "S1";

    const existingForSemester = await prisma.roomAttribution.findFirst({
      where: { roomId, semester },
    });

    if (existingForSemester) {
      if (existingForSemester.departmentId !== departmentId) {
        return NextResponse.json(
          {
            error: `This room is already attributed to ${existingForSemester.departmentId} for semester ${semester}.`,
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        {
          message: "Room is already attributed to this department.",
          attribution: existingForSemester,
        },
        { status: 200 }
      );
    }

    const created = await prisma.roomAttribution.create({
      data: {
        roomId,
        departmentId,
        semester,
        attributedById: actor.id,
      },
    });

    await writeAudit({
      actor,
      action: "ROOM_ATTRIBUTION_CREATE",
      objectType: "RoomAttribution",
      objectId: created.id,
      after: { roomId, departmentId, semester },
    });

    return NextResponse.json(
      { message: "Room attributed successfully.", attribution: created },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/rooms/attributions error:", error);
    return NextResponse.json(
      { error: "Failed to attribute room." },
      { status: 500 }
    );
  }
}
