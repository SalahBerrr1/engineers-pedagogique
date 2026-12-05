import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";

function isRoomCompatible(roomType, sessionType) {
  if (sessionType === "CM") return roomType === "AMPHI";
  if (sessionType === "TD") return roomType === "SMALL";
  if (sessionType === "TP") return roomType === "LAB" || roomType === "SMALL";
  return false;
}

const REQUEST_INCLUDE = {
  teacher: { select: { id: true, name: true, email: true } },
  decidedBy: { select: { id: true, name: true, email: true } },
  module: { select: { id: true, name: true, year: true, specialty: true } },
  group: { select: { id: true, name: true, year: true, specialty: true } },
  room: { select: { id: true, code: true, type: true, capacity: true } },
};

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER", "N1"]);
    if (response) return response;

    const where = actor.role === "TEACHER" ? { teacherId: actor.id } : {};

    const requests = await prisma.rattrapageRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json(requests, { status: 200 });
  } catch (error) {
    console.error("GET /api/rattrapages error:", error);
    return NextResponse.json(
      { error: "Failed to fetch rattrapage requests." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;

    const body = await request.json();
    const moduleId = Number(body.moduleId);
    const roomId = Number(body.roomId);
    const sessionType = String(body.type || "CM").trim().toUpperCase();
    const rawGroupId =
      body.groupId !== null && body.groupId !== undefined && body.groupId !== ""
        ? Number(body.groupId)
        : null;
    const day = String(body.day || "").trim();
    const time = String(body.time || "").trim();
    const rawMode = String(body.mode || "NORMAL").trim().toUpperCase();
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(rawMode) ? rawMode : "NORMAL";
    const reason = String(body.reason || "").trim() || null;

    if (!["CM", "TD", "TP"].includes(sessionType)) {
      return NextResponse.json(
        { error: "Invalid session type. Must be CM, TD, or TP." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(moduleId) || moduleId <= 0) {
      return NextResponse.json(
        { error: "Please select a valid module." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(roomId) || roomId <= 0) {
      return NextResponse.json(
        { error: "Please select a free room." },
        { status: 400 }
      );
    }

    if (!day || !time) {
      return NextResponse.json(
        { error: "Please select both day and time." },
        { status: 400 }
      );
    }

    const groupId = sessionType === "CM" ? null : rawGroupId;
    if (sessionType !== "CM" && (!Number.isInteger(groupId) || groupId <= 0)) {
      return NextResponse.json(
        { error: `Please select a group for ${sessionType} rattrapage sessions.` },
        { status: 400 }
      );
    }

    const [moduleRecord, roomRecord, groupRecord] = await Promise.all([
      prisma.module.findUnique({ where: { id: moduleId } }),
      prisma.room.findUnique({ where: { id: roomId } }),
      groupId ? prisma.group.findUnique({ where: { id: groupId } }) : Promise.resolve(null),
    ]);

    if (!moduleRecord) {
      return NextResponse.json({ error: "Module not found." }, { status: 404 });
    }
    if (!roomRecord) {
      return NextResponse.json({ error: "Selected room not found." }, { status: 404 });
    }
    if (roomRecord.status === "MAINTENANCE") {
      return NextResponse.json(
        { error: `Room ${roomRecord.code} is under maintenance.` },
        { status: 400 }
      );
    }
    if (!isRoomCompatible(roomRecord.type, sessionType)) {
      return NextResponse.json(
        { error: `Room ${roomRecord.code} (${roomRecord.type}) is not compatible with ${sessionType} sessions.` },
        { status: 400 }
      );
    }
    if (groupId && !groupRecord) {
      return NextResponse.json({ error: "Selected group not found." }, { status: 404 });
    }

    // Check conflicts against existing non-cancelled sessions
    const [roomSessionConflict, roomPendingConflict] = await Promise.all([
      prisma.session.findFirst({
        where: { roomId, day, time, mode, status: { not: "CANCELLED" } },
      }),
      prisma.rattrapageRequest.findFirst({
        where: { roomId, day, time, mode, status: "PENDING" },
      }),
    ]);

    if (roomSessionConflict || roomPendingConflict) {
      return NextResponse.json(
        { error: `Room ${roomRecord.code} is already booked or requested on ${day} at ${time}.` },
        { status: 409 }
      );
    }

    const [teacherSessionConflict, teacherPendingConflict] = await Promise.all([
      prisma.session.findFirst({
        where: { teacherId: actor.id, day, time, mode, status: { not: "CANCELLED" } },
      }),
      prisma.rattrapageRequest.findFirst({
        where: { teacherId: actor.id, day, time, mode, status: "PENDING" },
      }),
    ]);

    if (teacherSessionConflict || teacherPendingConflict) {
      return NextResponse.json(
        { error: `You already have a session or pending request on ${day} at ${time}.` },
        { status: 409 }
      );
    }

    if (groupId) {
      const [groupSessionConflict, groupPendingConflict] = await Promise.all([
        prisma.session.findFirst({
          where: { groupId, day, time, mode, status: { not: "CANCELLED" } },
        }),
        prisma.rattrapageRequest.findFirst({
          where: { groupId, day, time, mode, status: "PENDING" },
        }),
      ]);

      if (groupSessionConflict || groupPendingConflict) {
        return NextResponse.json(
          { error: `Group ${groupRecord.name} already has a session or pending request on ${day} at ${time}.` },
          { status: 409 }
        );
      }
    }

    const created = await prisma.rattrapageRequest.create({
      data: {
        teacherId: actor.id,
        moduleId,
        groupId,
        roomId,
        type: sessionType,
        day,
        time,
        mode,
        reason,
        status: "PENDING",
      },
      include: REQUEST_INCLUDE,
    });

    await writeAudit({
      actor,
      action: "RATTRAPAGE_REQUEST_CREATE",
      objectType: "RattrapageRequest",
      objectId: created.id,
      after: {
        moduleId,
        groupId,
        roomId,
        type: sessionType,
        day,
        time,
        mode,
        status: "PENDING",
      },
      reason,
    });

    const n1Users = await prisma.user.findMany({
      where: { role: "N1" },
      select: { email: true },
    });
    const recipients = n1Users.length > 0 ? n1Users.map((u) => u.email) : ["n1@pui.edu"];

    await Promise.all(
      recipients.map((email) =>
        sendNotification(
          "RATTRAPAGE_REQUEST",
          email,
          `Rattrapage Request: ${moduleRecord.name} (${sessionType})`,
          `${actor.name} requested a rattrapage session for ${moduleRecord.name} (${sessionType}${
            groupRecord ? ` · ${groupRecord.name}` : ""
          }) on ${day} at ${time} in room ${roomRecord.code}.${
            reason ? ` Reason: ${reason}` : ""
          }`
        )
      )
    );

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/rattrapages error:", error);
    return NextResponse.json(
      { error: "Failed to submit rattrapage request." },
      { status: 500 }
    );
  }
}
