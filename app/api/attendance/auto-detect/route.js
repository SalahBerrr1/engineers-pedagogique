import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/notifications";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function parseStartTimeMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return null;
  const startPart = timeStr.split("-")[0]?.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(startPart || "");
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

export async function POST() {
  try {
    const now = new Date();
    const todayName = DAY_NAMES[now.getDay()];
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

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
      const startMinutes = parseStartTimeMinutes(sess.time);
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
