import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

const FACULTY_LABELS = {
  "FAC-ENG": "Faculty of Engineering & Computer Science",
  "FAC-SCI": "Faculty of Exact Sciences",
  "FAC-ECO": "Faculty of Economics & Management",
  "FAC-TECH": "Faculty of Technology",
  "FAC-MATH": "Faculty of Mathematics",
  "FAC-INFO": "Faculty of Informatics",
};

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N3"]);
    if (response) return response;

    const [savedFaculties, departments, users] = await Promise.all([
      prisma.faculty.findMany({ orderBy: { name: "asc" } }),
      prisma.department.findMany({ orderBy: { name: "asc" } }),
      prisma.user.findMany({
        where: { role: { in: ["STUDENT", "TEACHER"] } },
        select: { id: true, role: true, facultyId: true },
      }),
    ]);

    const facultyMap = new Map();

    const ensureFaculty = (facultyId, overrides = {}) => {
      const id = String(facultyId || "FAC-ENG").trim().toUpperCase();
      if (!facultyMap.has(id)) {
        facultyMap.set(id, {
          id,
          name: overrides.name || FACULTY_LABELS[id] || `Faculty (${id})`,
          deanName: overrides.deanName || null,
          departments: [],
          studentsCount: 0,
          teachersCount: 0,
        });
      } else {
        const existing = facultyMap.get(id);
        if (overrides.name) existing.name = overrides.name;
        if (overrides.deanName) existing.deanName = overrides.deanName;
      }
      return facultyMap.get(id);
    };

    for (const fac of savedFaculties) {
      ensureFaculty(fac.code, { name: fac.name, deanName: fac.deanName });
    }

    for (const dept of departments) {
      const fac = ensureFaculty(dept.facultyId);
      fac.departments.push({
        id: dept.id,
        name: dept.name,
        code: dept.code,
      });
    }

    for (const user of users) {
      const fac = ensureFaculty(user.facultyId);
      if (user.role === "STUDENT") fac.studentsCount += 1;
      if (user.role === "TEACHER") fac.teachersCount += 1;
    }

    if (facultyMap.size === 0) {
      ensureFaculty("FAC-ENG");
    }

    const sorted = Array.from(facultyMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    return NextResponse.json(sorted, { status: 200 });
  } catch (error) {
    console.error("GET /api/rectorate/faculties error:", error);
    return NextResponse.json(
      { error: "Failed to load faculties overview." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N3"]);
    if (response) return response;

    const body = await request.json();
    const code = String(body.code || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "-");
    const name = String(body.name || "").trim();
    const deanName = String(body.deanName || "").trim() || null;

    if (!code || !name) {
      return NextResponse.json(
        { error: "Faculty code and name are required." },
        { status: 400 }
      );
    }

    const existing = await prisma.faculty.findFirst({
      where: {
        OR: [
          { code: { equals: code, mode: "insensitive" } },
          { name: { equals: name, mode: "insensitive" } },
        ],
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `A faculty with code "${code}" or name "${name}" already exists.` },
        { status: 409 }
      );
    }

    const created = await prisma.faculty.create({
      data: { code, name, deanName },
    });

    await writeAudit({
      actor,
      action: "FACULTY_CREATE",
      objectType: "Faculty",
      objectId: created.id,
      after: { code: created.code, name: created.name, deanName: created.deanName },
    });

    return NextResponse.json(
      {
        id: created.code,
        dbId: created.id,
        name: created.name,
        deanName: created.deanName,
        departments: [],
        studentsCount: 0,
        teachersCount: 0,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/rectorate/faculties error:", error);
    return NextResponse.json(
      { error: "Failed to create faculty." },
      { status: 500 }
    );
  }
}
