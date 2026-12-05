import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";

const REQUEST_INCLUDE = {
  teacher: { select: { id: true, name: true, email: true } },
  decidedBy: { select: { id: true, name: true, email: true } },
  module: { select: { id: true, name: true, year: true, specialty: true } },
  group: { select: { id: true, name: true, year: true, specialty: true } },
  room: { select: { id: true, code: true, type: true, capacity: true } },
};

export async function PATCH(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { id } = await params;
    const requestId = Number(id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return NextResponse.json(
        { error: "Invalid rattrapage request ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const status = String(body.status || "").trim().toUpperCase();
    const decisionReason = String(body.decisionReason || "").trim() || null;

    if (!["APPROVED", "REJECTED"].includes(status)) {
      return NextResponse.json(
        { error: "Status must be APPROVED or REJECTED." },
        { status: 400 }
      );
    }

    const existing = await prisma.rattrapageRequest.findUnique({
      where: { id: requestId },
      include: REQUEST_INCLUDE,
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Rattrapage request not found." },
        { status: 404 }
      );
    }

    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: `This rattrapage request has already been ${existing.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    let updated;

    if (status === "APPROVED") {
      // Re-verify no conflicts were introduced since the request was submitted
      const [roomConflict, teacherConflict, groupConflict] = await Promise.all([
        prisma.session.findFirst({
          where: {
            roomId: existing.roomId,
            day: existing.day,
            time: existing.time,
            mode: existing.mode,
            status: { not: "CANCELLED" },
          },
        }),
        prisma.session.findFirst({
          where: {
            teacherId: existing.teacherId,
            day: existing.day,
            time: existing.time,
            mode: existing.mode,
            status: { not: "CANCELLED" },
          },
        }),
        existing.groupId
          ? prisma.session.findFirst({
              where: {
                groupId: existing.groupId,
                day: existing.day,
                time: existing.time,
                mode: existing.mode,
                status: { not: "CANCELLED" },
              },
            })
          : Promise.resolve(null),
      ]);

      if (roomConflict) {
        return NextResponse.json(
          {
            error: `Room ${existing.room?.code || existing.roomId} is no longer free on ${existing.day} at ${existing.time}.`,
          },
          { status: 409 }
        );
      }
      if (teacherConflict) {
        return NextResponse.json(
          {
            error: `${existing.teacher?.name || "Teacher"} already has a session on ${existing.day} at ${existing.time}.`,
          },
          { status: 409 }
        );
      }
      if (groupConflict) {
        return NextResponse.json(
          {
            error: `Group ${existing.group?.name || existing.groupId} already has a session on ${existing.day} at ${existing.time}.`,
          },
          { status: 409 }
        );
      }

      const config = await prisma.timetableConfig.findFirst({
        orderBy: { id: "asc" },
      });

      updated = await prisma.$transaction(async (tx) => {
        const createdSession = await tx.session.create({
          data: {
            moduleId: existing.moduleId,
            groupId: existing.groupId,
            teacherId: existing.teacherId,
            roomId: existing.roomId,
            type: existing.type,
            day: existing.day,
            time: existing.time,
            mode: existing.mode,
            academicYear: config?.academicYear || "2025-2026",
            semester: config?.semester || "S1",
            status: "PUBLISHED",
          },
        });

        return tx.rattrapageRequest.update({
          where: { id: requestId },
          data: {
            status: "APPROVED",
            decisionReason,
            decidedById: actor.id,
            createdSessionId: createdSession.id,
          },
          include: REQUEST_INCLUDE,
        });
      });
    } else {
      updated = await prisma.rattrapageRequest.update({
        where: { id: requestId },
        data: {
          status: "REJECTED",
          decisionReason,
          decidedById: actor.id,
        },
        include: REQUEST_INCLUDE,
      });
    }

    await writeAudit({
      actor,
      action: `RATTRAPAGE_${status}`,
      objectType: "RattrapageRequest",
      objectId: updated.id,
      before: { status: existing.status },
      after: {
        status: updated.status,
        createdSessionId: updated.createdSessionId || null,
      },
      reason: decisionReason || existing.reason || null,
    });

    if (existing.teacher?.email) {
      await sendNotification(
        `RATTRAPAGE_${status}`,
        existing.teacher.email,
        status === "APPROVED"
          ? `Rattrapage Approved: ${existing.module?.name || "Session"}`
          : `Rattrapage Rejected: ${existing.module?.name || "Session"}`,
        status === "APPROVED"
          ? `Your rattrapage session for ${existing.module?.name} (${existing.type}) on ${existing.day} at ${existing.time} in room ${existing.room?.code} has been approved and added to the schedule.`
          : `Your rattrapage request for ${existing.module?.name} (${existing.type}) on ${existing.day} at ${existing.time} was rejected by the Department Head.${
              decisionReason ? ` Reason: ${decisionReason}` : ""
            }`
      );
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/rattrapages/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to process rattrapage request decision." },
      { status: 500 }
    );
  }
}
