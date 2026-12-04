import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const DEFAULT_CONFIG = {
  department: "Computer Science",
  academicYear: "2025-2026",
  semester: "S1",
  workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  startTime: "08:00",
  endTime: "17:00",
};

export async function GET() {
  try {
    let config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    if (!config) {
      config = await prisma.timetableConfig.create({
        data: DEFAULT_CONFIG,
      });
    }

    return NextResponse.json(config, { status: 200 });
  } catch (error) {
    console.error("GET /api/config error:", error);
    return NextResponse.json(
      { error: "Failed to load timetable configuration." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const {
      department,
      academicYear,
      semester,
      workingDays,
      startTime,
      endTime,
    } = body;

    if (!Array.isArray(workingDays) || workingDays.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one working day." },
        { status: 400 }
      );
    }

    if (!startTime || !endTime || startTime >= endTime) {
      return NextResponse.json(
        { error: "Working End Time must be later than Start Time." },
        { status: 400 }
      );
    }

    const existing = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    const data = {
      department: department || DEFAULT_CONFIG.department,
      academicYear: academicYear || DEFAULT_CONFIG.academicYear,
      semester: semester || DEFAULT_CONFIG.semester,
      workingDays,
      startTime,
      endTime,
    };

    const saved = existing
      ? await prisma.timetableConfig.update({
          where: { id: existing.id },
          data,
        })
      : await prisma.timetableConfig.create({ data });

    return NextResponse.json(saved, { status: 200 });
  } catch (error) {
    console.error("PUT /api/config error:", error);
    return NextResponse.json(
      { error: "Failed to save timetable configuration." },
      { status: 500 }
    );
  }
}
