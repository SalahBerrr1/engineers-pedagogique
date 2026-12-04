import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { autoCloseAllExpiredOpenSessions } from "@/lib/attendance";

export async function GET() {
  try {
    await autoCloseAllExpiredOpenSessions();

    const setting = await prisma.systemSetting.findFirst({
      orderBy: { id: "asc" },
    });
    const absenceLimit = setting?.absenceLimit ?? 6;
    const warningThreshold = Math.max(1, absenceLimit - 1);

    const students = await prisma.user.findMany({
      where: { role: "STUDENT" },
      include: {
        group: true,
        attendanceRecords: {
          where: {
            status: "ABSENT",
            attendanceSession: { status: "CLOSED" },
          },
          select: { id: true },
        },
        exclusionRequests: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { name: "asc" },
    });

    const alerts = students
      .map((s) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        groupName: s.group?.name || "Unassigned",
        absentCount: s.attendanceRecords.length,
        absenceLimit,
        exclusionStatus: s.exclusionRequests[0]?.status || null,
      }))
      .filter((s) => s.absentCount >= warningThreshold)
      .sort((a, b) => b.absentCount - a.absentCount);

    return NextResponse.json(alerts, { status: 200 });
  } catch (error) {
    console.error("GET /api/absences/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to load student absence alerts." },
      { status: 500 }
    );
  }
}
