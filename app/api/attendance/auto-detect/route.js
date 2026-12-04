import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
        select: { id: true },
        orderBy: { id: "asc" },
      }),
    ]);

    const detectedAbsences = [];

    for (const sess of todayPublished) {
      const startMinutes = parseStartTimeMinutes(sess.time);
      if (startMinutes === null) continue;

      const hasAttendanceSession = (sess.attendanceSessions?.length || 0) > 0;
      if (currentMinutes > startMinutes + 15 && !hasAttendanceSession) {
        const teacherName = sess.teacher?.name || "Unknown Teacher";
        const moduleName = sess.module?.name || `Module #${sess.moduleId}`;
        const timeLabel = sess.time || "Scheduled Time";

        await prisma.$transaction([
          prisma.session.update({
            where: { id: sess.id },
            data: { status: "TEACHER_ABSENT" },
          }),
          ...(n1User
            ? [
                prisma.notification.create({
                  data: {
                    userId: n1User.id,
                    title: "Teacher Absence Detected",
                    message: `Alert: Teacher ${teacherName} missed the 15-minute roll call window for ${moduleName} at ${timeLabel}.`,
                  },
                }),
              ]
            : []),
        ]);

        detectedAbsences.push({
          id: sess.id,
          teacherName,
          moduleName,
          time: timeLabel,
          day: sess.day,
          roomCode: sess.room?.code || "TBA",
        });
      }
    }

    const todayAbsentSessions = await prisma.session.findMany({
      where: {
        status: "TEACHER_ABSENT",
        day: { equals: todayName, mode: "insensitive" },
      },
      include: {
        teacher: { select: { name: true } },
        module: { select: { name: true } },
        room: { select: { code: true } },
      },
      orderBy: { time: "asc" },
    });

    return NextResponse.json(
      {
        today: todayName,
        detectedAbsences,
        todayAbsentSessions: todayAbsentSessions.map((s) => ({
          id: s.id,
          teacherName: s.teacher?.name || "Unknown Teacher",
          moduleName: s.module?.name || `Module #${s.moduleId}`,
          time: s.time || "—",
          day: s.day,
          roomCode: s.room?.code || "TBA",
        })),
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
