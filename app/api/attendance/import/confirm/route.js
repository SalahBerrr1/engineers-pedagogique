import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authorizeSessionTeacher,
  loadSessionGroupStudents,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";
import {
  formatStudentMatricule,
  normalizeAttendanceStatus,
} from "@/lib/attendanceImport";

export async function POST(request) {
  try {
    const body = await request.json();
    const sessionId = Number(body?.sessionId);
    const fileName = String(body?.fileName || "attendance.csv").trim();
    const rawRows = Array.isArray(body?.rows) ? body.rows : [];

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId is required." },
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

    if (rawRows.length === 0) {
      return NextResponse.json(
        { error: "Cannot confirm an import with zero valid rows." },
        { status: 400 }
      );
    }

    const groupStudents = await loadSessionGroupStudents(session);
    const studentById = new Map(groupStudents.map((s) => [s.id, s]));
    const studentByMatricule = new Map(
      groupStudents.map((s) => [formatStudentMatricule(s).toUpperCase(), s])
    );

    const seenStudentIds = new Set();
    const sanitizedRows = [];

    for (const row of rawRows) {
      const matched =
        (row.studentId ? studentById.get(Number(row.studentId)) : null) ||
        studentByMatricule.get(
          String(row.studentIdentifier || row.matricule || "")
            .trim()
            .toUpperCase()
        ) ||
        null;

      if (!matched) continue;
      if (seenStudentIds.has(matched.id)) continue;

      const normalizedStatus = normalizeAttendanceStatus(row.status);
      if (!normalizedStatus) continue;

      seenStudentIds.add(matched.id);
      sanitizedRows.push({
        studentIdentifier: formatStudentMatricule(matched),
        studentName: String(row.studentName || row.name || matched.name).trim(),
        status: normalizedStatus,
        studentId: matched.id,
      });
    }

    if (sanitizedRows.length === 0) {
      return NextResponse.json(
        { error: "No valid rows matched the session's group students." },
        { status: 400 }
      );
    }

    // Transactional replace: deletes previous import(s) for this session, then inserts new import + rows.
    // Stored completely separately from QR AttendanceRecord.
    const createdImport = await prisma.$transaction(async (tx) => {
      await tx.attendanceImport.deleteMany({
        where: { sessionId },
      });

      return tx.attendanceImport.create({
        data: {
          sessionId,
          teacherId: auth.actor.id,
          fileName: fileName || "attendance.csv",
          rows: {
            create: sanitizedRows,
          },
        },
        include: {
          rows: true,
        },
      });
    });

    const presentCount = createdImport.rows.filter(
      (r) => r.status === "PRESENT"
    ).length;
    const absentCount = createdImport.rows.filter(
      (r) => r.status === "ABSENT"
    ).length;

    return NextResponse.json(
      {
        id: createdImport.id,
        sessionId: createdImport.sessionId,
        fileName: createdImport.fileName,
        createdAt: createdImport.createdAt,
        totalRows: createdImport.rows.length,
        presentCount,
        absentCount,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/attendance/import/confirm error:", error);
    return NextResponse.json(
      { error: "Failed to save attendance import." },
      { status: 500 }
    );
  }
}
