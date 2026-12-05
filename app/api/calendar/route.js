import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

const DEFAULT_CALENDAR = {
  academicYear: "2025-2026",
  s1Start: "2025-09-15",
  s1End: "2026-01-20",
  s2Start: "2026-02-01",
  s2End: "2026-06-15",
  ramadanStart: "2026-02-18",
  ramadanEnd: "2026-03-20",
  holidays: [
    { date: "2025-11-01", label: "Revolution Day" },
    { date: "2026-01-01", label: "New Year's Day" },
  ],
};

async function upsertCalendar(body) {
  const academicYear =
    String(body.academicYear || "").trim() || DEFAULT_CALENDAR.academicYear;
  const s1Start = String(body.s1Start || "").trim() || DEFAULT_CALENDAR.s1Start;
  const s1End = String(body.s1End || "").trim() || DEFAULT_CALENDAR.s1End;
  const s2Start = String(body.s2Start || "").trim() || DEFAULT_CALENDAR.s2Start;
  const s2End = String(body.s2End || "").trim() || DEFAULT_CALENDAR.s2End;
  const ramadanStart =
    String(body.ramadanStart || "").trim() || DEFAULT_CALENDAR.ramadanStart;
  const ramadanEnd =
    String(body.ramadanEnd || "").trim() || DEFAULT_CALENDAR.ramadanEnd;

  const holidays = Array.isArray(body.holidays)
    ? body.holidays
        .map((h) => ({
          date: String(h?.date || "").trim(),
          label: String(h?.label || "Holiday").trim(),
        }))
        .filter((h) => Boolean(h.date))
    : [];

  const existing = await prisma.universityCalendar.findFirst({
    orderBy: { id: "asc" },
  });

  const data = {
    academicYear,
    s1Start,
    s1End,
    s2Start,
    s2End,
    ramadanStart,
    ramadanEnd,
    holidays,
  };

  return existing
    ? prisma.universityCalendar.update({ where: { id: existing.id }, data })
    : prisma.universityCalendar.create({ data });
}

export async function GET(request) {
  try {
    const { response } = await requireRole(request);
    if (response) return response;

    let calendar = await prisma.universityCalendar.findFirst({
      orderBy: { id: "asc" },
    });

    if (!calendar) {
      calendar = await prisma.universityCalendar.create({
        data: DEFAULT_CALENDAR,
      });
    }

    return NextResponse.json(calendar, { status: 200 });
  } catch (error) {
    console.error("GET /api/calendar error:", error);
    return NextResponse.json(
      { error: "Failed to load university calendar." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { response } = await requireRole(request, ["N3"]);
    if (response) return response;

    const body = await request.json();
    const saved = await upsertCalendar(body);
    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    console.error("POST /api/calendar error:", error);
    return NextResponse.json(
      { error: "Failed to save university calendar." },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const { response } = await requireRole(request, ["N3"]);
    if (response) return response;

    const body = await request.json();
    const saved = await upsertCalendar(body);
    return NextResponse.json(saved, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/calendar error:", error);
    return NextResponse.json(
      { error: "Failed to update university calendar." },
      { status: 500 }
    );
  }
}
