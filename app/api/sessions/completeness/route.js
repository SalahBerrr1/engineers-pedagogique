import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });

    const academicYear =
      searchParams.get("academicYear") || config?.academicYear || "2025-2026";
    const semester =
      searchParams.get("semester") || config?.semester || "S1";

    const [modules, groups, sessions] = await Promise.all([
      prisma.module.findMany({
        select: {
          id: true,
          year: true,
          specialty: true,
          requiredCm: true,
          requiredTd: true,
          requiredTp: true,
        },
      }),
      prisma.group.findMany({
        select: { id: true, year: true, specialty: true },
      }),
      prisma.session.findMany({
        where: { academicYear, semester },
        select: { id: true, status: true },
      }),
    ]);

    let required = 0;
    for (const mod of modules) {
      const matchingGroupCount = groups.filter(
        (g) => g.year === mod.year && g.specialty === mod.specialty
      ).length;
      required +=
        (mod.requiredCm ?? 1) +
        ((mod.requiredTd ?? 1) + (mod.requiredTp ?? 1)) * matchingGroupCount;
    }

    const queued = sessions.length;
    const unassigned = sessions.filter((s) => s.status === "UNASSIGNED").length;
    const isComplete = required > 0 && queued >= required;

    return NextResponse.json(
      {
        required,
        queued,
        unassigned,
        isComplete,
        academicYear,
        semester,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/sessions/completeness error:", error);
    return NextResponse.json(
      { error: "Failed to calculate timetable completeness." },
      { status: 500 }
    );
  }
}
