import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function DELETE(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const [, , , , , , deletedSessions] = await prisma.$transaction([
      prisma.justification.deleteMany({}),
      prisma.attendanceRecord.deleteMany({}),
      prisma.attendanceSession.deleteMany({}),
      prisma.attendance.deleteMany({}),
      prisma.attendanceImportRow.deleteMany({}),
      prisma.attendanceImport.deleteMany({}),
      prisma.session.deleteMany({}),
    ]);

    await writeAudit({
      actor,
      action: "SESSIONS_CLEAR",
      objectType: "Session",
      after: { deletedCount: deletedSessions.count },
    });

    return NextResponse.json(
      {
        success: true,
        message: "All sessions cleared.",
        count: deletedSessions.count,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/sessions/clear error:", error);
    return NextResponse.json(
      { error: "Failed to clear all sessions." },
      { status: 500 }
    );
  }
}
