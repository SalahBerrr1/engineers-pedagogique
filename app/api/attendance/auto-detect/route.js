import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/notifications";
import { parseSessionTimeRange } from "@/lib/sessionTime";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";

export async function POST() {
  try {
    const now = await getServerNowInAlgiers();
    const todayName = now.dayName;
    const currentMinutes = now.minutes;

    const [todayPublished, n1User] = await Promise.all([
      prisma.session.findMany({
        where: {
          status: "PUBLISHED",
          day: { equals: todayName, mode: "insensitive" },
        },
        include: {
          teacher: { select: { id: true, name: true, email: true } },
          module: { select: { id: true, name: true } },
          room: { select: { id: true, code: true } },
          attendanceSessions: { select: { id: true } },
        },
      }),
      prisma.user.findFirst({
        where: { role: "N1" },
        select: { id: true, email: true },
        orderBy: { id: "asc" },
      }),
    ]);

    const n1Email = n1User?.email || "n1@pui.edu";
    let detectedCount = 0;

    for (const sess of todayPublished) {
      const { startMinutes } = parseSessionTimeRange(sess.time);
      if (startMinutes === null) continue;

      const hasAttendanceSession = (sess.attendanceSessions?.length || 0) > 0;
      if (currentMinutes > startMinutes + 15 && !hasAttendanceSession) {
        const teacherName = sess.teacher?.name || "Unknown Teacher";
        const moduleName = sess.module?.name || `Module #${sess.moduleId}`;
        const timeLabel = sess.time || "Scheduled Time";

        await prisma.session.update({
          where: { id: sess.id },
          data: { status: "TEACHER_ABSENT" },
        });

        await sendNotification(
          "TEACHER_ABSENT",
          n1Email,
          "RG-14 Alert: Teacher Absence Detected",
          `${teacherName} missed the 15-minute roll call window for ${moduleName} (${timeLabel}).`
        );

        detectedCount += 1;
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
