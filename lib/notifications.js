import { prisma } from "@/lib/prisma";

/**
 * Centralized Notification Event System helper.
 * Records an EmailOutbox entry and, when a matching User exists,
 * creates an in-app Notification record as well.
 *
 * Supports optional localized subject/body objects ({ en, fr, ar }) with
 * fallback to the existing string language when locale is unavailable.
 */
function resolveLocalizedText(value, locale = "en") {
  if (value && typeof value === "object") {
    return String(
      value[locale] || value.en || value.fr || value.ar || ""
    );
  }
  return String(value || "");
}

export async function sendNotification(
  eventType,
  recipientEmail,
  subject,
  body,
  options = {}
) {
  const normalizedEmail = String(recipientEmail || "").trim().toLowerCase();
  if (!normalizedEmail) {
    return { emailOutbox: null, notification: null };
  }

  const locale = ["en", "fr", "ar"].includes(options?.locale)
    ? options.locale
    : "en";
  const resolvedSubject =
    resolveLocalizedText(subject, locale) || String(eventType || "Notification");
  const resolvedBody = resolveLocalizedText(body, locale);

  const emailOutbox = await prisma.emailOutbox.create({
    data: {
      to: normalizedEmail,
      subject: resolvedSubject,
      body: resolvedBody,
    },
  });

  let notification = null;
  const recipientUser = await prisma.user.findFirst({
    where: { email: { equals: normalizedEmail, mode: "insensitive" } },
    select: { id: true },
  });

  if (recipientUser) {
    const title = eventType
      ? `[${String(eventType).toUpperCase()}] ${resolvedSubject}`
      : resolvedSubject;
    notification = await prisma.notification.create({
      data: {
        userId: recipientUser.id,
        title,
        message: resolvedBody,
      },
    });
  }

  return { emailOutbox, notification };
}

/**
 * Deduplicates recipient emails and dispatches sendNotification to every
 * concerned user so each receives both an EmailOutbox entry and an in-app Notification.
 */
export async function sendBulkNotifications(
  eventType,
  recipientEmails,
  subject,
  body,
  options = {}
) {
  const uniqueEmails = Array.from(
    new Set(
      (Array.isArray(recipientEmails) ? recipientEmails : [])
        .map((e) => String(e || "").trim().toLowerCase())
        .filter(Boolean)
    )
  );

  if (uniqueEmails.length === 0) return [];

  return Promise.all(
    uniqueEmails.map((email) =>
      sendNotification(eventType, email, subject, body, options)
    )
  );
}

/**
 * Resolves all User records for the given normalized RBAC roles.
 * Automatically expands "N2" / "DEAN" to match both enum values.
 */
export async function getUsersByRoles(roles, { facultyId } = {}) {
  const expanded = new Set();
  for (const r of Array.isArray(roles) ? roles : [roles]) {
    const upper = String(r || "").trim().toUpperCase();
    if (upper === "N2" || upper === "DEAN") {
      expanded.add("N2");
      expanded.add("DEAN");
    } else if (upper) {
      expanded.add(upper);
    }
  }
  if (expanded.size === 0) return [];

  const where = {
    role: { in: Array.from(expanded) },
    ...(facultyId ? { facultyId } : {}),
  };

  return prisma.user.findMany({
    where,
    select: { id: true, name: true, email: true, role: true, facultyId: true },
    orderBy: { id: "asc" },
  });
}

/**
 * Resolves all STUDENT users concerned by a session or rattrapage request:
 * - For TD / TP (groupId is set): all students in that specific group.
 * - For CM (groupId is null): all students in groups matching the module's year & specialty.
 */
export async function getConcernedStudentsForSession({ moduleId, groupId }) {
  if (groupId) {
    return prisma.user.findMany({
      where: { role: "STUDENT", groupId: Number(groupId) },
      select: { id: true, name: true, email: true },
    });
  }

  if (!moduleId) return [];

  const mod = await prisma.module.findUnique({
    where: { id: Number(moduleId) },
    select: { year: true, specialty: true },
  });

  if (!mod) return [];

  return prisma.user.findMany({
    where: {
      role: "STUDENT",
      group: {
        year: mod.year,
        specialty: mod.specialty,
      },
    },
    select: { id: true, name: true, email: true },
  });
}

/**
 * RBAC notification when a Teacher submits a rattrapage request:
 * - N1 (Department Head): notified to review and approve/reject.
 * - Teacher (requester): confirmation that the request is pending approval.
 */
export async function notifyRattrapageSubmitted(req) {
  const moduleName = req.module?.name || `Module #${req.moduleId}`;
  const groupLabel = req.group?.name || "All Groups / Promotion";
  const roomCode = req.room?.code || `Room #${req.roomId}`;
  const teacherName = req.teacher?.name || "Teacher";

  const n1Users = await getUsersByRoles(["N1"]);
  const n1Emails = n1Users.length > 0 ? n1Users.map((u) => u.email) : ["n1@pui.edu"];

  await sendBulkNotifications(
    "RATTRAPAGE_REQUEST",
    n1Emails,
    `Rattrapage Request: ${moduleName} (${req.type})`,
    `${teacherName} requested a rattrapage session for ${moduleName} (${req.type} · ${groupLabel}) on ${req.day} at ${req.time} in room ${roomCode}.${
      req.reason ? ` Reason: ${req.reason}` : ""
    }`
  );

  if (req.teacher?.email) {
    await sendNotification(
      "RATTRAPAGE_REQUEST_SUBMITTED",
      req.teacher.email,
      `Rattrapage Request Submitted: ${moduleName} (${req.type})`,
      `Your rattrapage request for ${moduleName} (${req.type} · ${groupLabel}) on ${req.day} at ${req.time} in room ${roomCode} has been sent to the Department Head (N1) for approval.`
    );
  }
}

/**
 * RBAC notification when N1 approves or rejects a rattrapage request:
 * - Teacher: notified of the approval or rejection (+ decision reason).
 * - Concerned Students (group or CM promotion): notified automatically when APPROVED.
 */
export async function notifyRattrapageDecision(req, status, decisionReason = null) {
  const moduleName = req.module?.name || `Module #${req.moduleId}`;
  const groupLabel = req.group?.name || "All Groups / Promotion";
  const roomCode = req.room?.code || `Room #${req.roomId}`;
  const teacherName = req.teacher?.name || "Teacher";

  if (req.teacher?.email) {
    await sendNotification(
      `RATTRAPAGE_${status}`,
      req.teacher.email,
      status === "APPROVED"
        ? `Rattrapage Approved: ${moduleName} (${req.type})`
        : `Rattrapage Rejected: ${moduleName} (${req.type})`,
      status === "APPROVED"
        ? `Your rattrapage session for ${moduleName} (${req.type} · ${groupLabel}) on ${req.day} at ${req.time} in room ${roomCode} has been approved by the Department Head and added to the timetable.`
        : `Your rattrapage request for ${moduleName} (${req.type} · ${groupLabel}) on ${req.day} at ${req.time} was rejected by the Department Head.${
            decisionReason ? ` Reason: ${decisionReason}` : ""
          }`
    );
  }

  if (status === "APPROVED") {
    const students = await getConcernedStudentsForSession({
      moduleId: req.moduleId,
      groupId: req.groupId,
    });
    if (students.length > 0) {
      await sendBulkNotifications(
        "RATTRAPAGE_SCHEDULED",
        students.map((s) => s.email),
        `New Rattrapage Session: ${moduleName} (${req.type})`,
        `A makeup (rattrapage) session for ${moduleName} (${req.type} · ${groupLabel}) with ${teacherName} has been scheduled on ${req.day} at ${req.time} in room ${roomCode}.`
      );
    }
  }
}

/**
 * RBAC notification when a session is cancelled (e.g. Teacher declares absence or N1 cancels):
 * - N1: notified so a makeup session can be arranged.
 * - Concerned Students: notified that the session is cancelled.
 * - Teacher: notified if N1 cancelled the session.
 */
export async function notifySessionCancelled(session, actor, reason = null) {
  const moduleName = session.module?.name || `Module #${session.moduleId}`;
  const groupLabel = session.group?.name || "All Groups / Promotion";
  const roomCode = session.room?.code || "TBD";
  const teacherName = session.teacher?.name || "Teacher";
  const slot = `${session.day || "TBD"} at ${session.time || "TBD"}`;

  const [n1Users, students] = await Promise.all([
    getUsersByRoles(["N1"]),
    getConcernedStudentsForSession({
      moduleId: session.moduleId,
      groupId: session.groupId,
    }),
  ]);

  const n1Emails = n1Users.length > 0 ? n1Users.map((u) => u.email) : ["n1@pui.edu"];

  await sendBulkNotifications(
    "SESSION_CANCELLED",
    n1Emails,
    `Session Cancelled: ${moduleName} (${session.type})`,
    `${actor?.name || teacherName} (${actor?.role || "TEACHER"}) cancelled ${moduleName} (${session.type} · ${groupLabel}) scheduled on ${slot} (Room ${roomCode}).${
      reason ? ` Reason: ${reason}` : ""
    }`
  );

  if (students.length > 0) {
    await sendBulkNotifications(
      "SESSION_CANCELLED",
      students.map((s) => s.email),
      `Session Cancelled: ${moduleName} (${session.type})`,
      `Your ${moduleName} (${session.type} · ${groupLabel}) session with ${teacherName} scheduled on ${slot} has been cancelled.${
        reason ? ` Reason: ${reason}` : ""
      }`
    );
  }

  if (actor?.role === "N1" && session.teacher?.email) {
    await sendNotification(
      "SESSION_CANCELLED",
      session.teacher.email,
      `Session Cancelled by Department Head: ${moduleName} (${session.type})`,
      `Your ${moduleName} (${session.type} · ${groupLabel}) session on ${slot} has been cancelled by the Department Head.${
        reason ? ` Reason: ${reason}` : ""
      }`
    );
  }
}

/**
 * RBAC notification when N1 modifies a session's day, time, or room:
 * - Teacher: notified of the schedule change.
 * - Concerned Students: notified of the schedule change.
 */
export async function notifySessionUpdated(session, reason = null) {
  const moduleName = session.module?.name || `Module #${session.moduleId}`;
  const groupLabel = session.group?.name || "All Groups / Promotion";
  const roomCode = session.room?.code || "TBD";
  const slot = `${session.day || "TBD"} at ${session.time || "TBD"}`;

  const students = await getConcernedStudentsForSession({
    moduleId: session.moduleId,
    groupId: session.groupId,
  });

  const recipients = [
    ...(session.teacher?.email ? [session.teacher.email] : []),
    ...students.map((s) => s.email),
  ];

  if (recipients.length > 0) {
    await sendBulkNotifications(
      "SESSION_UPDATED",
      recipients,
      `Schedule Updated: ${moduleName} (${session.type})`,
      `The ${moduleName} (${session.type} · ${groupLabel}) session has been updated to ${slot} in room ${roomCode}.${
        reason ? ` Reason: ${reason}` : ""
      }`
    );
  }
}

/**
 * RBAC notification when N1 publishes draft sessions:
 * - All concerned Teachers and Students receive a timetable publication notice.
 */
export async function notifySessionsPublished(publishedSessions) {
  if (!Array.isArray(publishedSessions) || publishedSessions.length === 0) {
    return;
  }

  const teacherEmails = new Set();
  const studentEmails = new Set();

  for (const s of publishedSessions) {
    if (s.teacher?.email) teacherEmails.add(s.teacher.email);
  }

  const studentGroups = await Promise.all(
    publishedSessions.map((s) =>
      getConcernedStudentsForSession({
        moduleId: s.moduleId,
        groupId: s.groupId,
      })
    )
  );
  for (const list of studentGroups) {
    for (const st of list) {
      if (st.email) studentEmails.add(st.email);
    }
  }

  if (teacherEmails.size > 0) {
    await sendBulkNotifications(
      "TIMETABLE_PUBLISHED",
      Array.from(teacherEmails),
      "Timetable Published",
      `The Department Head (N1) has published ${publishedSessions.length} new session(s) to the timetable. Please check your teaching schedule.`
    );
  }

  if (studentEmails.size > 0) {
    await sendBulkNotifications(
      "TIMETABLE_PUBLISHED",
      Array.from(studentEmails),
      "Timetable Published",
      `The Department Head (N1) has published updates to your timetable (${publishedSessions.length} session(s)). Please check your student portal.`
    );
  }
}
