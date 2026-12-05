import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import {
  notifySessionCancelled,
  notifySessionUpdated,
} from "@/lib/notifications";

const ALLOWED_STATUSES = new Set(["UNASSIGNED", "DRAFT", "PUBLISHED", "CANCELLED"]);

export async function PATCH(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1", "TEACHER"]);
    if (response) return response;

    const { id } = await params;
    const sessionId = Number(id);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Invalid session ID." },
        { status: 400 }
      );
    }

    const existing = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const reason = String(body.reason || "").trim();
    const isScheduleEdit =
      body.day !== undefined || body.time !== undefined || body.roomId !== undefined;

    if (isScheduleEdit) {
      if (actor.role !== "N1") {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      if (existing.status === "PUBLISHED" && !reason) {
        return NextResponse.json(
          {
            code: "REASON_REQUIRED",
            error: "A reason is required to modify a published session.",
          },
          { status: 400 }
        );
      }

      const day = body.day ?? existing.day;
      const time = body.time ?? existing.time;
      const roomId = Number(body.roomId ?? existing.roomId);

      if (!day || !time || !roomId) {
        return NextResponse.json(
          { error: "Day, time, and roomId are required." },
          { status: 400 }
        );
      }

      const roomRecord = await prisma.room.findUnique({
        where: { id: roomId },
      });

      if (!roomRecord) {
        return NextResponse.json(
          { error: "Selected room not found." },
          { status: 404 }
        );
      }

      if (roomRecord.status === "MAINTENANCE") {
        return NextResponse.json(
          { error: `Room ${roomRecord.code} is in maintenance and cannot be booked.` },
          { status: 400 }
        );
      }

      if (existing.type === "CM" && roomRecord.type !== "AMPHI") {
        return NextResponse.json(
          { error: "CM sessions must be scheduled in an AMPHI room." },
          { status: 400 }
        );
      }
      if (existing.type === "TD" && roomRecord.type !== "SMALL") {
        return NextResponse.json(
          { error: "TD sessions must be scheduled in a SMALL room." },
          { status: 400 }
        );
      }
      if (existing.type === "TP" && roomRecord.type !== "LAB") {
        return NextResponse.json(
          { error: "TP sessions must be scheduled in a LAB room." },
          { status: 400 }
        );
      }

      // Conflict checks EXCLUDING the current session (and ignoring CANCELLED)
      const roomConflict = await prisma.session.findFirst({
        where: {
          id: { not: sessionId },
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

      const teacherConflict = await prisma.session.findFirst({
        where: {
          id: { not: sessionId },
          teacherId: existing.teacherId,
          day,
          time,
          status: { not: "CANCELLED" },
        },
      });
      if (teacherConflict) {
        return NextResponse.json(
          { error: `Teacher is already booked on ${day} at ${time}.` },
          { status: 409 }
        );
      }

      if (existing.groupId) {
        const groupConflict = await prisma.session.findFirst({
          where: {
            id: { not: sessionId },
            groupId: existing.groupId,
            day,
            time,
            status: { not: "CANCELLED" },
          },
        });
        if (groupConflict) {
          return NextResponse.json(
            { error: `Group already has a session on ${day} at ${time}.` },
            { status: 409 }
          );
        }
      }

      const updated = await prisma.session.update({
        where: { id: sessionId },
        data: {
          day,
          time,
          roomId: roomRecord.id,
          status: existing.status === "UNASSIGNED" ? "DRAFT" : existing.status,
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
        action: "SESSION_UPDATE",
        objectType: "Session",
        objectId: updated.id,
        before: {
          day: existing.day,
          time: existing.time,
          roomId: existing.roomId,
          status: existing.status,
        },
        after: {
          day: updated.day,
          time: updated.time,
          roomId: updated.roomId,
          status: updated.status,
        },
        reason: reason || null,
      });

      if (updated.status === "PUBLISHED") {
        await notifySessionUpdated(updated, reason || null);
      }

      return NextResponse.json(updated, { status: 200 });
    }

    // Status-only update (e.g. Teacher declaring absence -> CANCELLED, or N1)
    const { status } = body;
    if (!status || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Invalid status. Expected UNASSIGNED, DRAFT, PUBLISHED, or CANCELLED." },
        { status: 400 }
      );
    }

    if (actor.role === "TEACHER") {
      if (existing.teacherId !== actor.id || status !== "CANCELLED") {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
    }

    if (existing.status === "PUBLISHED" && actor.role === "N1" && !reason) {
      return NextResponse.json(
        {
          code: "REASON_REQUIRED",
          error: "A reason is required to modify a published session.",
        },
        { status: 400 }
      );
    }

    const updated = await prisma.session.update({
      where: { id: sessionId },
      data: { status },
      include: {
        module: true,
        group: true,
        teacher: true,
        room: true,
      },
    });

    await writeAudit({
      actor,
      action: "SESSION_STATUS_UPDATE",
      objectType: "Session",
      objectId: updated.id,
      before: { status: existing.status },
      after: { status: updated.status },
      reason: reason || null,
    });

    if (status === "CANCELLED" && existing.status !== "CANCELLED") {
      await notifySessionCancelled(updated, actor, reason || null);
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/sessions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update session." },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { id } = await params;
    const sessionId = Number(id);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Invalid session ID." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    if (session.status === "PUBLISHED") {
      return NextResponse.json(
        { error: "Cannot delete a published session." },
        { status: 403 }
      );
    }

    await prisma.session.delete({
      where: { id: sessionId },
    });

    await writeAudit({
      actor,
      action: "SESSION_DELETE",
      objectType: "Session",
      objectId: sessionId,
      before: {
        moduleId: session.moduleId,
        groupId: session.groupId,
        teacherId: session.teacherId,
        roomId: session.roomId,
        day: session.day,
        time: session.time,
        status: session.status,
      },
    });

    return NextResponse.json(
      { message: "Session deleted successfully." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/sessions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete session." },
      { status: 500 }
    );
  }
}
