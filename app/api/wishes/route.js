import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;
    const teacher = actor;

    const wishes = await prisma.wish.findMany({
      where: { teacherId: teacher.id },
      include: { module: true },
      orderBy: { rank: "asc" },
    });

    return NextResponse.json({ teacherId: teacher.id, wishes }, { status: 200 });
  } catch (error) {
    console.error("GET /api/wishes error:", error);
    return NextResponse.json(
      { error: "Failed to load teacher wishes." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;
    const teacher = actor;

    const body = await request.json();
    const rawIds = Array.isArray(body.moduleIds) ? body.moduleIds : [];
    const moduleIds = rawIds.map((id) => Number(id));

    if (
      moduleIds.length !== 3 ||
      moduleIds.some((id) => !Number.isInteger(id) || id <= 0)
    ) {
      return NextResponse.json(
        { error: "Please select 3 valid modules for Choice 1, Choice 2, and Choice 3." },
        { status: 400 }
      );
    }

    if (new Set(moduleIds).size !== 3) {
      return NextResponse.json(
        { error: "Please select 3 distinct modules." },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.wish.deleteMany({ where: { teacherId: teacher.id } }),
      prisma.wish.createMany({
        data: moduleIds.map((moduleId, index) => ({
          teacherId: teacher.id,
          moduleId,
          rank: index + 1,
        })),
      }),
    ]);

    const saved = await prisma.wish.findMany({
      where: { teacherId: teacher.id },
      include: { module: true },
      orderBy: { rank: "asc" },
    });

    return NextResponse.json(
      { message: "Wishes submitted successfully.", wishes: saved },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/wishes error:", error);
    return NextResponse.json(
      { error: "Failed to save teacher wishes." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;
    const teacher = actor;

    await prisma.wish.deleteMany({
      where: { teacherId: teacher.id },
    });

    return NextResponse.json(
      { message: "Wishes cleared successfully." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/wishes error:", error);
    return NextResponse.json(
      { error: "Failed to clear teacher wishes." },
      { status: 500 }
    );
  }
}
