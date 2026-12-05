import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

const DEFAULT_DEPARTMENTS = [
  { name: "Computer Science", code: "CS", facultyId: "FAC-ENG" },
  { name: "Electronics", code: "EE", facultyId: "FAC-ENG" },
  { name: "Mechanical Engineering", code: "ME", facultyId: "FAC-ENG" },
  { name: "Civil Engineering", code: "CE", facultyId: "FAC-ENG" },
];

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["N2"]);
    if (response) return response;
    const facultyId = actor.facultyId || "FAC-ENG";

    const existingCount = await prisma.department.count({
      where: { facultyId },
    });

    if (existingCount === 0) {
      await prisma.department.createMany({
        data: DEFAULT_DEPARTMENTS.map((d) => ({ ...d, facultyId })),
        skipDuplicates: true,
      });
    }

    const config = await prisma.timetableConfig.findFirst({
      orderBy: { id: "asc" },
    });
    const semester = config?.semester || "S1";

    const [departments, attributions] = await Promise.all([
      prisma.department.findMany({
        where: { facultyId },
        orderBy: { name: "asc" },
      }),
      prisma.roomAttribution.groupBy({
        by: ["departmentId"],
        where: { semester },
        _count: { _all: true },
      }),
    ]);

    const countByDept = new Map(
      attributions.map((a) => [a.departmentId, a._count._all])
    );

    const enriched = departments.map((dept) => ({
      ...dept,
      attributedRoomsCount: countByDept.get(dept.name) || 0,
    }));

    return NextResponse.json(
      { facultyId, semester, departments: enriched },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/departments error:", error);
    return NextResponse.json(
      { error: "Failed to load faculty departments." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N2"]);
    if (response) return response;

    const body = await request.json();
    const name = String(body.name || "").trim();
    const code = String(body.code || "").trim().toUpperCase();

    if (!name || !code) {
      return NextResponse.json(
        { error: "Department name and code are required." },
        { status: 400 }
      );
    }

    const existing = await prisma.department.findFirst({
      where: {
        OR: [{ name }, { code }],
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: `A department with name "${name}" or code "${code}" already exists.` },
        { status: 400 }
      );
    }

    const facultyId = actor.facultyId || "FAC-ENG";
    const created = await prisma.department.create({
      data: { name, code, facultyId },
    });

    return NextResponse.json(
      { ...created, attributedRoomsCount: 0 },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/departments error:", error);
    return NextResponse.json(
      { error: "Failed to create department." },
      { status: 500 }
    );
  }
}
