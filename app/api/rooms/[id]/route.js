import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N2"]);
    if (response) return response;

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

    await writeAudit({
      actor,
      action: "ROOM_STATUS_UPDATE",
      objectType: "Room",
      objectId: updated.id,
      before: { status: existing.status, code: existing.code },
      after: { status: updated.status, code: updated.code },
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
