import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(request, { params }) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "N2" && role !== "DEAN") {
      return NextResponse.json(
        { error: "Only the Dean (N2) can update room status." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const roomId = Number(id);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      return NextResponse.json(
        { error: "Invalid room ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const status = String(body.status || "").trim().toUpperCase();
    if (!["AVAILABLE", "MAINTENANCE"].includes(status)) {
      return NextResponse.json(
        { error: "Status must be AVAILABLE or MAINTENANCE." },
        { status: 400 }
      );
    }

    const existing = await prisma.room.findUnique({ where: { id: roomId } });
    if (!existing) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }

    const updated = await prisma.room.update({
      where: { id: roomId },
      data: { status },
    });

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/rooms/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update room status." },
      { status: 500 }
    );
  }
}
