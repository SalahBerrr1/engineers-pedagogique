import { prisma } from "@/lib/prisma";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";
import { getSessionStatus } from "@/lib/sessionWindow";

/**
 * Extract the scheduled end time (HH:MM) from a session time range string
 * such as "08:00 - 09:30" or "10:00".
 */
export function parseSessionEndTime(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return null;
  const parts = timeStr
    .split("-")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const endPart = parts[parts.length - 1];
  const match = /^(\d{1,2}):(\d{2})$/.exec(endPart);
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

  return { hours, minutes };
}

/**
 * Extract the scheduled start time (HH:MM) from a session time range string
 * such as "08:00 - 09:30" or "08:00".
 */
export function parseSessionStartTime(timeStr) {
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

  return { hours, minutes };
}

/**
 * Returns true when currentTime > startTime + graceMinutes (default 15 mins).
 */
export function isPastSessionStartGracePeriod(
  timeStr,
  graceMinutes = 15,
  now = new Date()
) {
  const start = parseSessionStartTime(timeStr);
  if (!start) return false;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const deadlineMinutes = start.hours * 60 + start.minutes + graceMinutes;

  return currentMinutes > deadlineMinutes;
}

/**
 * If an AttendanceSession was wrongly auto-closed while the session is still
 * LIVE or OPEN according to getSessionStatus (Africa/Algiers), reopen it
 * and remove ONLY the ABSENT rows created by auto-close (mode === "AUTO"),
 * preserving all real QR or MANUAL scans.
 *
 * Returns true if the attendance session was reopened.
 */
export async function reopenWronglyAutoClosedSessionIfActive(
  attendanceSession,
  algiersNow = null
) {
  if (!attendanceSession || attendanceSession.status !== "CLOSED") {
    return false;
  }

  const session =
    attendanceSession.session ||
    (await prisma.session.findUnique({
      where: { id: attendanceSession.sessionId },
    }));

  if (!session) return false;

  const now = algiersNow || (await getServerNowInAlgiers());
  const win = getSessionStatus(session, now, true);

  if (win.status !== "LIVE" && win.status !== "OPEN") {
    return false;
  }

  // Only reopen if it was closed by auto-close (has mode === "AUTO" absent rows)
  const autoAbsentCount = await prisma.attendanceRecord.count({
    where: {
      attendanceSessionId: attendanceSession.id,
      mode: "AUTO",
      status: "ABSENT",
    },
  });

  if (autoAbsentCount === 0) {
    return false;
  }

  await prisma.$transaction([
    prisma.attendanceRecord.deleteMany({
      where: {
        attendanceSessionId: attendanceSession.id,
        mode: "AUTO",
        status: "ABSENT",
      },
    }),
    prisma.attendanceSession.update({
      where: { id: attendanceSession.id },
      data: { status: "OPEN" },
    }),
  ]);

  return true;
}

/**
 * Lazily closes an OPEN AttendanceSession ONLY when getSessionStatus(session, now, true)
 * returns "CLOSED" (i.e. now > end + 10 min in Africa/Algiers, or a past day),
 * marking all unscanned students in the session's group as ABSENT with mode "AUTO".
 *
 * Returns true if the session was auto-closed during this call.
 */
export async function autoCloseAttendanceSessionIfExpired(
  attendanceSession,
  algiersNow = null
) {
  if (!attendanceSession || attendanceSession.status !== "OPEN") {
    return false;
  }

  const session =
    attendanceSession.session ||
    (await prisma.session.findUnique({
      where: { id: attendanceSession.sessionId },
    }));

  if (!session) {
    return false;
  }

  const now = algiersNow || (await getServerNowInAlgiers());
  const win = getSessionStatus(session, now, true);

  // ONLY auto-close when status is strictly CLOSED (now > end + 10 min in Africa/Algiers)
  if (win.status !== "CLOSED") {
    return false;
  }

  const studentWhere = session.groupId
    ? { role: "STUDENT", groupId: session.groupId }
    : { role: "STUDENT" };

  const [students, existingRecords] = await Promise.all([
    prisma.user.findMany({
      where: studentWhere,
      select: { id: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { attendanceSessionId: attendanceSession.id },
      select: { studentId: true, status: true },
    }),
  ]);

  const presentOrRecordedIds = new Set(
    existingRecords
      .filter((r) => r.status === "PRESENT" || r.status === "ABSENT")
      .map((r) => r.studentId)
  );

  const absentRows = students
    .filter((s) => !presentOrRecordedIds.has(s.id))
    .map((s) => ({
      attendanceSessionId: attendanceSession.id,
      studentId: s.id,
      status: "ABSENT",
      mode: "AUTO",
    }));

  await prisma.$transaction([
    prisma.attendanceSession.update({
      where: { id: attendanceSession.id },
      data: { status: "CLOSED" },
    }),
    ...(absentRows.length > 0
      ? [
          prisma.attendanceRecord.createMany({
            data: absentRows,
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);

  return true;
}

/**
 * Lazily auto-closes all OPEN AttendanceSessions whose attendance window
 * is CLOSED according to getSessionStatus (Africa/Algiers).
 */
export async function autoCloseAllExpiredOpenSessions(algiersNow = null) {
  const now = algiersNow || (await getServerNowInAlgiers());
  const openSessions = await prisma.attendanceSession.findMany({
    where: { status: "OPEN" },
    include: { session: true },
  });

  for (const attSession of openSessions) {
    await autoCloseAttendanceSessionIfExpired(attSession, now);
  }
}
