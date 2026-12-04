import { NextResponse } from "next/server";
import {
  authorizeSessionTeacher,
  loadSessionGroupStudents,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";
import { MAX_CSV_BYTES, validateAttendanceCsv } from "@/lib/attendanceImport";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const sessionId = Number(formData.get("sessionId"));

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

    if (!file || typeof file.text !== "function") {
      return NextResponse.json(
        { error: "A CSV file is required." },
        { status: 400 }
      );
    }

    const fileName = String(file.name || "attendance.csv");
    if (!fileName.toLowerCase().endsWith(".csv")) {
      return NextResponse.json(
        { error: "Invalid file type. Only .csv files are allowed." },
        { status: 400 }
      );
    }

    if (typeof file.size === "number" && file.size > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the maximum allowed size of 2 MB." },
        { status: 400 }
      );
    }

    const rawText = await file.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the maximum allowed size of 2 MB." },
        { status: 400 }
      );
    }

    const groupStudents = await loadSessionGroupStudents(session);
    const validation = validateAttendanceCsv(rawText, groupStudents);

    if (validation.missingColumns.length > 0) {
      return NextResponse.json(
        {
          error: `Missing required column(s): ${validation.missingColumns.join(", ")}. Expected columns: matricule, name, status.`,
          missingColumns: validation.missingColumns,
          validRows: [],
          errorRows: [],
          unmatchedStudents: validation.unmatchedStudents,
        },
        { status: 400 }
      );
    }

    const presentCount = validation.validRows.filter(
      (r) => r.status === "PRESENT"
    ).length;
    const absentCount = validation.validRows.filter(
      (r) => r.status === "ABSENT"
    ).length;

    return NextResponse.json(
      {
        sessionId,
        fileName,
        validRows: validation.validRows,
        errorRows: validation.errorRows,
        unmatchedStudents: validation.unmatchedStudents,
        summary: {
          validCount: validation.validRows.length,
          errorCount: validation.errorRows.length,
          unmatchedCount: validation.unmatchedStudents.length,
          presentCount,
          absentCount,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/attendance/import/preview error:", error);
    return NextResponse.json(
      { error: "Failed to preview CSV attendance file." },
      { status: 500 }
    );
  }
}

