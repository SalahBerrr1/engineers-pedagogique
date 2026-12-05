import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

const NORMAL_DEFAULT_SLOTS = [
  { startTime: "08:00", endTime: "09:30" },
  { startTime: "09:30", endTime: "11:00" },
  { startTime: "11:00", endTime: "12:30" },
  { startTime: "12:30", endTime: "14:00" },
  { startTime: "14:00", endTime: "15:30" },
  { startTime: "15:30", endTime: "17:00" },
];

const MODE_FALLBACK_SLOTS = {
  RAMADAN: [
    { startTime: "08:30", endTime: "09:15" },
    { startTime: "09:20", endTime: "10:05" },
    { startTime: "10:15", endTime: "11:00" },
    { startTime: "11:05", endTime: "11:50" },
  ],
  EXAM: [
    { startTime: "08:30", endTime: "10:30" },
    { startTime: "11:00", endTime: "13:00" },
    { startTime: "14:00", endTime: "16:00" },
  ],
};

function normalizeMode(raw) {
  const m = String(raw || "NORMAL").trim().toUpperCase();
  return ["NORMAL", "RAMADAN", "EXAM"].includes(m) ? m : "NORMAL";
}

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const mode = normalizeMode(searchParams.get("mode"));
    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });
    const departmentId =
      searchParams.get("departmentId")?.trim() ||
      config?.department ||
      "Computer Science";

    if (mode === "NORMAL") {
      return NextResponse.json(
        {
          mode,
          departmentId,
          readOnly: true,
          slots: NORMAL_DEFAULT_SLOTS.map((s, idx) => ({
            id: `normal-${idx + 1}`,
            mode: "NORMAL",
            departmentId,
            ...s,
          })),
        },
        { status: 200 }
      );
    }

    const saved = await prisma.customTimeSlot.findMany({
      where: { mode, departmentId },
      orderBy: { startTime: "asc" },
    });

    const slots =
      saved.length > 0
        ? saved
        : (MODE_FALLBACK_SLOTS[mode] || []).map((s, idx) => ({
            id: `default-${mode}-${idx + 1}`,
            mode,
            departmentId,
            ...s,
          }));

    return NextResponse.json(
      {
        mode,
        departmentId,
        readOnly: false,
        isDefault: saved.length === 0,
        slots,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/timetable/slots error:", error);
    return NextResponse.json(
      { error: "Failed to load timetable slots." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const mode = normalizeMode(body.mode);

    if (mode === "NORMAL") {
      return NextResponse.json(
        { error: "NORMAL mode uses fixed default time slots." },
        { status: 400 }
      );
    }

    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });
    const departmentId =
      String(body.departmentId || "").trim() ||
      config?.department ||
      "Computer Science";

    const rawSlots = Array.isArray(body.slots) ? body.slots : [];
    if (rawSlots.length === 0) {
      return NextResponse.json(
        { error: "At least one time slot is required." },
        { status: 400 }
      );
    }

    const timeRegex = /^\d{2}:\d{2}$/;
    const cleanSlots = [];
    for (const s of rawSlots) {
      const startTime = String(s.startTime || "").trim();
      const endTime = String(s.endTime || "").trim();
      if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
        return NextResponse.json(
          { error: "Each slot must have valid HH:MM start and end times." },
          { status: 400 }
        );
      }
      if (startTime >= endTime) {
        return NextResponse.json(
          { error: `End time (${endTime}) must be after start time (${startTime}).` },
          { status: 400 }
        );
      }
      cleanSlots.push({ mode, departmentId, startTime, endTime });
    }

    await prisma.$transaction([
      prisma.customTimeSlot.deleteMany({
        where: { mode, departmentId },
      }),
      prisma.customTimeSlot.createMany({
        data: cleanSlots,
      }),
    ]);

    const saved = await prisma.customTimeSlot.findMany({
      where: { mode, departmentId },
      orderBy: { startTime: "asc" },
    });

    await writeAudit({
      actor,
      action: "TIMETABLE_SLOTS_UPDATE",
      objectType: "CustomTimeSlot",
      objectId: `${departmentId}:${mode}`,
      after: { mode, departmentId, slotCount: saved.length },
    });

    return NextResponse.json(
      {
        message: `${mode} time slots saved successfully.`,
        mode,
        departmentId,
        slots: saved,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/timetable/slots error:", error);
    return NextResponse.json(
      { error: "Failed to save custom time slots." },
      { status: 500 }
    );
  }
}
