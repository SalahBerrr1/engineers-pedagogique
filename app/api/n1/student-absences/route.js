import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "N1") {
      return NextResponse.json(
        { error: "Only Department Head (N1) can view department student absences." },
        { status: 403 }
      );
    }

    const [students, utilisateurs] = await Promise.all([
      prisma.user.findMany({
        where: { role: "STUDENT" },
        include: {
          group: true,
          attendanceRecords: {
            where: { status: "ABSENT" },
            select: { id: true },
          },
          exclusionRequests: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, status: true },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.utilisateur.findMany({
        select: { email: true, matricule: true },
      }),
    ]);

    const matriculeByEmail = new Map(
      utilisateurs.map((u) => [u.email.toLowerCase(), u.matricule])
    );

    const groupedMap = new Map();

    for (const student of students) {
      const specialty = student.group?.specialty || "General";
      if (!groupedMap.has(specialty)) {
        groupedMap.set(specialty, []);
      }
      groupedMap.get(specialty).push({
        id: student.id,
        name: student.name,
        email: student.email,
        progresStudentId:
          matriculeByEmail.get(student.email.toLowerCase()) || null,
        group: student.group?.name || "Unassigned",
        absences: student.attendanceRecords.length,
        exclusionStatus: student.exclusionRequests[0]?.status || null,
      });
    }

    const result = Array.from(groupedMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([specialty, list]) => ({
        specialty,
        students: list.sort(
          (a, b) => b.absences - a.absences || a.name.localeCompare(b.name)
        ),
      }));

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("GET /api/n1/student-absences error:", error);
    return NextResponse.json(
      { error: "Failed to fetch student absences." },
      { status: 500 }
    );
  }
}
