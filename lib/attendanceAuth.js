import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

/**
 * Load a Session with its module, group, teacher, and room.
 */
export async function loadSessionWithContext(sessionId) {
  return prisma.session.findUnique({
    where: { id: sessionId },
    include: {
      module: true,
      group: true,
      teacher: {
        select: { id: true, name: true, email: true, role: true, facultyId: true },
      },
      room: true,
    },
  });
}

/**
 * Load all students belonging to a session's group (or all students if CM / no groupId).
 */
export async function loadSessionGroupStudents(session) {
  const where = session.groupId
    ? { role: "STUDENT", groupId: session.groupId }
    : { role: "STUDENT" };
  return prisma.user.findMany({
    where,
    select: { id: true, name: true, email: true, groupId: true },
    orderBy: { id: "asc" },
  });
}

/**
 * Resolve the acting teacher user from the verified session cookie and verify they own `session.teacherId`.
 * Returns { ok: true, actor } or { ok: false, status: 401 | 403, error }.
 */
export async function authorizeSessionTeacher(request, session) {
  const actor = await getSession(request);
  if (!actor) {
    return {
      ok: false,
      status: 401,
      error: "UNAUTHENTICATED",
    };
  }

  if (actor.role !== "TEACHER") {
    return {
      ok: false,
      status: 403,
      error: "FORBIDDEN",
    };
  }

  if (actor.id !== session.teacherId) {
    return {
      ok: false,
      status: 403,
      error: "FORBIDDEN",
    };
  }

  return { ok: true, actor };
}

/**
 * Authorize export access from verified session cookie:
 * - The session's teacher (TEACHER), OR
 * - An N1 Department Head of the same faculty.
 * Everyone else receives 401 (no cookie) or 403.
 */
export async function authorizeAttendanceExport(request, session) {
  const actor = await getSession(request);
  if (!actor) {
    return {
      ok: false,
      status: 401,
      error: "UNAUTHENTICATED",
    };
  }

  if (actor.role === "TEACHER") {
    if (actor.id !== session.teacherId) {
      return { ok: false, status: 403, error: "FORBIDDEN" };
    }
    return { ok: true, actor };
  }

  if (actor.role === "N1") {
    const sessionFacultyId = (session.teacher?.facultyId || "FAC-ENG").toUpperCase();
    const actorFacultyId = (actor.facultyId || "FAC-ENG").toUpperCase();
    if (actorFacultyId !== sessionFacultyId) {
      return { ok: false, status: 403, error: "FORBIDDEN" };
    }
    return { ok: true, actor };
  }

  return {
    ok: false,
    status: 403,
    error: "FORBIDDEN",
  };
}
