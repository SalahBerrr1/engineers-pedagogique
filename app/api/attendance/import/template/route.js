import { NextResponse } from "next/server";
import {
  authorizeSessionTeacher,
  loadSessionGroupStudents,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";
import { escapeCsvCell, formatStudentMatricule } from "@/lib/attendanceImport";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = Number(searchParams.get("sessionId"));

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId query parameter is required." },
        { status: 400 }
      );
    }

    const session = await loadSessionWithContext(sessionId);
    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const auth = await authorizeSessionTeacher(request, session);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const students = await loadSessionGroupStudents(session);

    const lines = ["matricule,name,status"];
    for (const student of students) {
      const matricule = formatStudentMatricule(student);
      lines.push(
        [escapeCsvCell(matricule), escapeCsvCell(student.name), "PRESENT"].join(
          ","
        )
      );
    }

    const csvContent = `\uFEFF${lines.join("\r\n")}\r\n`;
    const fileName = `attendance-template-session-${sessionId}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    console.error("GET /api/attendance/import/template error:", error);
    return NextResponse.json(
      { error: "Failed to generate CSV template." },
      { status: 500 }
    );
  }
}
