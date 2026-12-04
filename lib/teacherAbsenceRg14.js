import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/notifications";

/**
 * Idempotently marks a session as TEACHER_ABSENT (RG-14) and dispatches a single
 * EmailOutbox + Notification TEACHER_ABSENCE_ALERT to the N1 Department Head.
 *
 * Uses an atomic conditional updateMany so concurrent requests, polling, or reloads
 * never create duplicate absence records or duplicate emails.
 *
 * Returns true if this call transitioned the session to TEACHER_ABSENT, false if already recorded.
 */
export async function recordTeacherAbsenceIfNeeded(session) {
  if (!session || !session.id) return false;

  const updated = await prisma.session.updateMany({
    where: {
      id: session.id,
      status: { not: "TEACHER_ABSENT" },
    },
    data: { status: "TEACHER_ABSENT" },
  });

  if (updated.count === 0) {
    return false;
  }

  const n1User = await prisma.user.findFirst({
    where: { role: "N1" },
    select: { id: true, email: true },
    orderBy: { id: "asc" },
  });

  const n1Email = n1User?.email || "n1@pui.edu";
  const teacherName = session.teacher?.name || "Unknown Teacher";
  const moduleName = session.module?.name || `Module #${session.moduleId}`;
  const timeLabel = session.time || "Scheduled Time";

  await sendNotification(
    "TEACHER_ABSENCE_ALERT",
    n1Email,
    "RG-14 Alert: Teacher Absence Detected",
    `${teacherName} missed the 15-minute roll call window for ${moduleName} (${timeLabel}).`
  );

  return true;
}
