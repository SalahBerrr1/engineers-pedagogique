import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function POST(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const moduleId = Number(body.moduleId);
    const type = String(body.type || "").toUpperCase();
    const count = Math.min(5, Math.max(1, Number(body.count) || 1));

    if (!moduleId || !["CM", "TD", "TP"].includes(type)) {
      return NextResponse.json(
        { error: "Valid moduleId and session type (CM, TD, or TP) are required." },
        { status: 400 }
      );
    }

    const [config, mod] = await Promise.all([
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
      prisma.module.findUnique({ where: { id: moduleId } }),
    ]);

    if (!mod) {
      return NextResponse.json({ error: "Module not found." }, { status: 404 });
    }

    const academicYear = body.academicYear || config?.academicYear || "2025-2026";
    const semester = body.semester || config?.semester || "S1";
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(
      String(body.mode || "").toUpperCase()
    )
      ? String(body.mode).toUpperCase()
      : "NORMAL";

    const targetYear = Number(body.year) || mod.year;
    const targetSpecialty = body.specialty || mod.specialty;

    const [matchingGroups, teachingAssignment] = await Promise.all([
      prisma.group.findMany({
        where: { year: targetYear, specialty: targetSpecialty },
        orderBy: { name: "asc" },
      }),
      prisma.teachingAssignment.findFirst({
        where: { moduleId, type },
        orderBy: { id: "asc" },
      }),
    ]);

    if (!teachingAssignment) {
      return NextResponse.json(
        {
          error: `No teacher is assigned to "${mod.name}" (${type}) in Teaching Assignments. Please assign a teacher first.`,
        },
        { status: 400 }
      );
    }

    const sessionsToCreate = [];

    if (type === "CM") {
      for (let i = 0; i < count; i += 1) {
        sessionsToCreate.push({
          moduleId,
          groupId: null,
          teacherId: teachingAssignment.teacherId,
          roomId: null,
          type: "CM",
          academicYear,
          semester,
          mode,
          day: null,
          time: null,
          status: "UNASSIGNED",
        });
      }
    } else {
      if (matchingGroups.length === 0) {
        return NextResponse.json(
          {
            error: `No groups found for Year ${targetYear} - ${targetSpecialty}.`,
          },
          { status: 400 }
        );
      }

      for (const grp of matchingGroups) {
        for (let i = 0; i < count; i += 1) {
          sessionsToCreate.push({
            moduleId,
            groupId: grp.id,
            teacherId: teachingAssignment.teacherId,
            roomId: null,
            type,
            academicYear,
            semester,
            mode,
            day: null,
            time: null,
            status: "UNASSIGNED",
          });
        }
      }
    }

    const created = await prisma.session.createMany({
      data: sessionsToCreate,
    });

    return NextResponse.json(
      {
        message: `Queued ${created.count} UNASSIGNED ${type} session(s) for "${mod.name}".`,
        count: created.count,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/sessions/queue-unassigned error:", error);
    return NextResponse.json(
      { error: "Failed to queue unassigned sessions." },
      { status: 500 }
    );
  }
}
