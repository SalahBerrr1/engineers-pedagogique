import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const FACULTY_LABELS = {
  "FAC-ENG": "Faculty of Engineering & Computer Science",
  "FAC-SCI": "Faculty of Exact Sciences",
  "FAC-ECO": "Faculty of Economics & Management",
};

function isRectorate(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "N3" || role === "RECTORATE";
}

export async function GET(request) {
  try {
    if (!isRectorate(request)) {
      return NextResponse.json(
        { error: "Access denied. Rectorate (N3) role required." },
        { status: 403 }
      );
    }

    const [departments, users] = await Promise.all([
      prisma.department.findMany({ orderBy: { name: "asc" } }),
      prisma.user.findMany({
        where: { role: { in: ["STUDENT", "TEACHER"] } },
        select: { id: true, role: true, facultyId: true },
      }),
    ]);

    const facultyMap = new Map();

    const ensureFaculty = (facultyId) => {
      const id = facultyId || "FAC-ENG";
      if (!facultyMap.has(id)) {
        facultyMap.set(id, {
          id,
          name: FACULTY_LABELS[id] || `Faculty (${id})`,
          departments: [],
          studentsCount: 0,
          teachersCount: 0,
        });
      }
      return facultyMap.get(id);
    };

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

    return NextResponse.json(Array.from(facultyMap.values()), { status: 200 });
  } catch (error) {
    console.error("GET /api/rectorate/faculties error:", error);
    return NextResponse.json(
      { error: "Failed to load faculties overview." },
      { status: 500 }
    );
  }
}
