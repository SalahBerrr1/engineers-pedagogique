import { prisma } from "@/lib/prisma";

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
 * Returns true when the current server time is strictly past the session's
 * scheduled end time.
 */
export function isSessionPastEndTime(timeStr, now = new Date()) {
  const end = parseSessionEndTime(timeStr);
  if (!end) return false;

  const currentSeconds =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const endSeconds = end.hours * 3600 + end.minutes * 60;

  return currentSeconds > endSeconds;
}

/**
 * Lazily closes an OPEN AttendanceSession if the current server time has passed
 * its associated Session's scheduled endTime, marking all unscanned students
 * in the session's group as ABSENT with mode "AUTO".
 *
 * Returns true if the session was auto-closed during this call.
 */
export async function autoCloseAttendanceSessionIfExpired(
  attendanceSession,
  now = new Date()
) {
  if (!attendanceSession || attendanceSession.status !== "OPEN") {
    return false;
  }

  const session =
    attendanceSession.session ||
    (await prisma.session.findUnique({
      where: { id: attendanceSession.sessionId },
    }));

  if (!session || !isSessionPastEndTime(session.time, now)) {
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
 * Lazily auto-closes all OPEN AttendanceSessions whose scheduled endTime
 * has already passed.
 */
export async function autoCloseAllExpiredOpenSessions(now = new Date()) {
  const openSessions = await prisma.attendanceSession.findMany({
    where: { status: "OPEN" },
    include: { session: true },
  });

  for (const attSession of openSessions) {
    await autoCloseAttendanceSessionIfExpired(attSession, now);
  }
}
