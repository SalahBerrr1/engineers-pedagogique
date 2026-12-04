import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function DELETE() {
  try {
    const [, , , , deletedSessions] = await prisma.$transaction([
      prisma.justification.deleteMany({}),
      prisma.attendanceRecord.deleteMany({}),
      prisma.attendanceSession.deleteMany({}),
      prisma.attendance.deleteMany({}),
      prisma.session.deleteMany({}),
    ]);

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
