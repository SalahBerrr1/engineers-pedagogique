import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";
import { getSessionStatus } from "@/lib/sessionWindow";
import { recordTeacherAbsenceIfNeeded } from "@/lib/teacherAbsenceRg14";

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["TEACHER"]);
    if (response) return response;

    const now = await getServerNowInAlgiers();
    const todayName = now.dayName;

    const todayPublished = await prisma.session.findMany({
      where: {
        teacherId: actor.id,
        status: "PUBLISHED",
        day: { equals: todayName, mode: "insensitive" },
      },
      include: {
        teacher: { select: { id: true, name: true, email: true } },
        module: { select: { id: true, name: true } },
        room: { select: { id: true, code: true } },
        attendanceSessions: { select: { id: true } },
      },
    });

    let detectedCount = 0;

    for (const sess of todayPublished) {
      const qrOpened = (sess.attendanceSessions?.length || 0) > 0;
      const win = getSessionStatus(sess, now, qrOpened);

      if (win.status === "EXPIRED") {
        const transitioned = await recordTeacherAbsenceIfNeeded(sess);
        if (transitioned) {
          detectedCount += 1;
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        count: detectedCount,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/attendance/auto-detect error:", error);
    return NextResponse.json(
      { error: "Failed to run teacher absence auto-detection." },
      { status: 500 }
    );
  }
}
