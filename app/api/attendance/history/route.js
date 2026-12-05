import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { classifySession } from "@/lib/sessionTime";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;
    const teacher = actor;

    const sessions = await prisma.session.findMany({
      where: {
        teacherId: teacher.id,
        status: "PUBLISHED",
      },
      include: {
        module: true,
        room: true,
        group: true,
        attendanceSessions: {
          include: { records: true },
          orderBy: { id: "desc" },
        },
      },
      orderBy: { id: "desc" },
    });

    const now = await getServerNowInAlgiers();

    const pastSessions = sessions
      .filter((sess) => {
        const classification = classifySession(sess, now);
        if (
          classification === "ENDED" ||
          classification === "EARLIER_THIS_WEEK"
        ) {
          return true;
        }
        return sess.attendanceSessions.some((a) => a.status === "CLOSED");
      })
      .map((sess) => {
        const latestAtt = sess.attendanceSessions[0] || null;
        const records = latestAtt?.records || [];
        const presentCount = records.filter(
          (r) => r.status === "PRESENT"
        ).length;
        const absentCount = records.filter(
          (r) => r.status === "ABSENT"
        ).length;

        return {
          id: sess.id,
          day: sess.day || "—",
          time: sess.time || "—",
          type: sess.type,
          moduleName: sess.module?.name || `Module #${sess.moduleId}`,
          groupName: sess.group?.name || "All Groups",
          roomCode: sess.room?.code || "Unassigned",
          presentCount,
          absentCount,
          attendanceDate: latestAtt?.expiresAt || null,
          attendanceStatus: latestAtt?.status || "NO_ROLL_CALL",
        };
      });

    return NextResponse.json(
      {
        teacherName: teacher.name,
        sessions: pastSessions,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/attendance/history error:", error);
    return NextResponse.json(
      { error: "Failed to load attendance history." },
      { status: 500 }
    );
  }
}
