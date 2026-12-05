import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;
    const [teachingAssignments, groupAssignments] = await Promise.all([
      prisma.teachingAssignment.findMany({
        include: { module: true, teacher: true },
        orderBy: { id: "desc" },
      }),
      prisma.groupAssignment.findMany({
        include: { module: true, group: true, teacher: true },
        orderBy: { id: "desc" },
      }),
    ]);

    return NextResponse.json(
      { teachingAssignments, groupAssignments },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/assignments error:", error);
    return NextResponse.json(
      { error: "Failed to fetch assignments." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const moduleId = Number(body.moduleId);
    const type = String(body.type || "").toUpperCase();
    const teacherIds = Array.isArray(body.teacherIds)
      ? body.teacherIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : [];

    if (!moduleId || !["CM", "TD", "TP"].includes(type) || teacherIds.length === 0) {
      return NextResponse.json(
        { error: "Please select a module, session type (CM/TD/TP), and at least one teacher." },
        { status: 400 }
      );
    }

    const mod = await prisma.module.findUnique({ where: { id: moduleId } });
    if (!mod) {
      return NextResponse.json({ error: "Module not found." }, { status: 404 });
    }

    // Always record TeachingAssignment for each selected teacher
    await Promise.all(
      teacherIds.map((teacherId) =>
        prisma.teachingAssignment.upsert({
          where: {
            teacherId_moduleId_type: { teacherId, moduleId, type },
          },
          update: {},
          create: { teacherId, moduleId, type },
        })
      )
    );

    await writeAudit({
      actor,
      action: "ASSIGNMENT_CREATE",
      objectType: "TeachingAssignment",
      objectId: `${moduleId}:${type}`,
      after: { moduleId, type, teacherIds },
    });

    if (type === "CM") {
      return NextResponse.json(
        {
          message: `Assigned ${teacherIds.length} teacher(s) to ${mod.name} (CM).`,
          distributedCount: 0,
        },
        { status: 201 }
      );
    }

    // For TD/TP: distribute matching Year & Specialty groups evenly among teachers
    const matchingGroups = await prisma.group.findMany({
      where: { year: mod.year, specialty: mod.specialty },
      orderBy: { name: "asc" },
    });

    if (matchingGroups.length === 0) {
      return NextResponse.json(
        {
          error: `No groups found for Year ${mod.year} - ${mod.specialty}.`,
        },
        { status: 400 }
      );
    }

    const assignments = matchingGroups.map((group, idx) => {
      const assignedTeacherId = teacherIds[idx % teacherIds.length];
      return {
        moduleId,
        type,
        groupId: group.id,
        teacherId: assignedTeacherId,
      };
    });

    await prisma.$transaction(
      assignments.map((a) =>
        prisma.groupAssignment.upsert({
          where: {
            moduleId_type_groupId: {
              moduleId: a.moduleId,
              type: a.type,
              groupId: a.groupId,
            },
          },
          update: { teacherId: a.teacherId },
          create: a,
        })
      )
    );

    return NextResponse.json(
      {
        message: `Evenly distributed ${matchingGroups.length} group(s) across ${teacherIds.length} teacher(s) for ${mod.name} (${type}).`,
        distributedCount: assignments.length,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/assignments error:", error);
    return NextResponse.json(
      { error: "Failed to save teaching assignments." },
      { status: 500 }
    );
  }
}
