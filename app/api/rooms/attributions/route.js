import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function isDeanAuthorized(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "DEAN" || role === "N2";
}

export async function GET(request) {
  try {
    if (!isDeanAuthorized(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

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
    if (!isDeanAuthorized(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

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

    const email = (request.headers.get("x-user-email") || "")
      .trim()
      .toLowerCase();
    let deanUser = null;
    if (email) {
      deanUser = await prisma.user.findUnique({ where: { email } });
    }
    if (!deanUser) {
      deanUser = await prisma.user.findFirst({
        where: { role: { in: ["DEAN", "N2"] } },
      });
    }

    const created = await prisma.roomAttribution.create({
      data: {
        roomId,
        departmentId,
        semester,
        attributedById: deanUser?.id || null,
      },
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
