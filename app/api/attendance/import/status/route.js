import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authorizeAttendanceExport,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";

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

    const auth = await authorizeAttendanceExport(request, session);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const latest = await prisma.attendanceImport.findFirst({
      where: { sessionId },
      include: { rows: { select: { status: true } } },
      orderBy: { createdAt: "desc" },
    });

    if (!latest) {
      return NextResponse.json({ latestImport: null }, { status: 200 });
    }

    const presentCount = latest.rows.filter(
      (r) => r.status === "PRESENT"
    ).length;
    const absentCount = latest.rows.filter((r) => r.status === "ABSENT").length;

    return NextResponse.json(
      {
        latestImport: {
          id: latest.id,
          sessionId: latest.sessionId,
          fileName: latest.fileName,
          createdAt: latest.createdAt,
          totalRows: latest.rows.length,
          presentCount,
          absentCount,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/attendance/import/status error:", error);
    return NextResponse.json(
      { error: "Failed to load attendance import status." },
      { status: 500 }
    );
  }
}
