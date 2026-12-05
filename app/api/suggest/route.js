import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIME_SLOTS = [
  "08:30 - 10:00",
  "10:15 - 11:45",
  "13:30 - 15:00",
  "15:15 - 16:45",
];

// Map integer timeslot IDs (1..24) <-> { day, time }
const TIMESLOT_MAP = [];
let slotCounter = 1;
for (const day of DAYS) {
  for (const time of TIME_SLOTS) {
    TIMESLOT_MAP.push({ id: slotCounter++, day, time });
  }
}

export async function POST(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const teacherId = Number(body.teacherId);
    const groupId = Number(body.groupId);

    if (!teacherId || !groupId) {
      return NextResponse.json(
        { error: "Please select both a Teacher and a Group before requesting a suggestion." },
        { status: 400 }
      );
    }

    const [draftSessions, availableRooms] = await Promise.all([
      prisma.session.findMany({
        where: { status: "DRAFT" },
        select: { id: true, teacherId: true, groupId: true, day: true, time: true },
      }),
      prisma.room.findMany({
        where: { status: { not: "MAINTENANCE" } },
        select: { id: true, code: true, status: true },
      }),
    ]);

    if (availableRooms.length === 0) {
      return NextResponse.json(
        { error: "No available rooms found (all rooms are in maintenance)." },
        { status: 400 }
      );
    }

    const candidateSessionId = 999999;

    const solverPayload = {
      sessions: [
        ...draftSessions.map((s) => ({
          id: s.id,
          teacher_id: s.teacherId,
          group_id: s.groupId,
        })),
        {
          id: candidateSessionId,
          teacher_id: teacherId,
          group_id: groupId,
        },
      ],
      rooms: availableRooms.map((r) => ({
        id: r.id,
        is_maintenance: r.status === "MAINTENANCE",
      })),
      timeslots: TIMESLOT_MAP.map((t) => t.id),
    };

    const solverResponse = await fetch("http://host.docker.internal:5001/solve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(solverPayload),
    });

    const solverData = await solverResponse.json();
    if (!solverResponse.ok || solverData.status !== "success") {
      return NextResponse.json(
        { error: solverData.message || "AI scheduler could not find a conflict-free slot." },
        { status: 422 }
      );
    }

    const assigned = (solverData.schedule || []).find(
      (item) => item.session_id === candidateSessionId
    );

    if (!assigned) {
      return NextResponse.json(
        { error: "AI scheduler did not return an assignment for this session." },
        { status: 500 }
      );
    }

    const slot = TIMESLOT_MAP.find((t) => t.id === assigned.timeslot_id) || TIMESLOT_MAP[0];
    const matchedRoom = availableRooms.find((r) => r.id === assigned.room_id);

    return NextResponse.json(
      {
        roomId: assigned.room_id,
        room: matchedRoom?.code || "",
        day: slot.day,
        time: slot.time,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/suggest error:", error);
    return NextResponse.json(
      { error: "Failed to connect to the AI scheduler service." },
      { status: 500 }
    );
  }
}
