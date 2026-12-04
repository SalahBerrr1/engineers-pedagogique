import { prisma } from "@/lib/prisma";

/**
 * Extract role and identity headers from an incoming API Request.
 */
export function getRequestActor(request) {
  const role = (request.headers.get("x-user-role") || "").trim().toUpperCase();
  const email = (request.headers.get("x-user-email") || "").trim().toLowerCase();
  const department = (request.headers.get("x-user-department") || "").trim();
  const facultyId = (request.headers.get("x-user-faculty") || "").trim();
  const teacherIdHeader = request.headers.get("x-teacher-id");
  const teacherId = teacherIdHeader ? Number(teacherIdHeader) : null;
  return { role, email, department, facultyId, teacherId };
}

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
 * Resolve the acting teacher user and verify they own `session.teacherId`.
 * Returns { ok: true, actor } or { ok: false, status: 403, error }.
 */
export async function authorizeSessionTeacher(request, session) {
  const { role, email, teacherId } = getRequestActor(request);

  if (role !== "TEACHER" && role !== "A2") {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied. Only the session's teacher (A2) can perform this action.",
    };
  }

  let actor = null;
  if (email) {
    actor = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, role: true, facultyId: true },
    });
  } else if (Number.isInteger(teacherId) && teacherId > 0) {
    actor = await prisma.user.findUnique({
      where: { id: teacherId },
      select: { id: true, name: true, email: true, role: true, facultyId: true },
    });
  }

  if (!actor || (actor.role !== "TEACHER" && actor.role !== "A2")) {
    return {
      ok: false,
      status: 403,
      error: "Access denied. Valid teacher identity is required.",
    };
  }

  if (actor.id !== session.teacherId) {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied. You can only manage attendance imports for your own sessions.",
    };
  }

  return { ok: true, actor };
}

/**
 * Authorize export access:
 * - The session's teacher (A2), OR
 * - The N1 Department Head of the same department/faculty.
 * Everyone else (including STUDENT, other teachers, N1 of another department, N2, N3) receives 403.
 */
export async function authorizeAttendanceExport(request, session) {
  const { role, email, department, facultyId } = getRequestActor(request);

  if (role === "TEACHER" || role === "A2") {
    return authorizeSessionTeacher(request, session);
  }

  if (role === "N1") {
    let n1User = null;
    if (email) {
      n1User = await prisma.user.findUnique({
        where: { email },
        select: { id: true, name: true, email: true, role: true, facultyId: true },
      });
    } else {
      n1User = await prisma.user.findFirst({
        where: { role: "N1" },
        select: { id: true, name: true, email: true, role: true, facultyId: true },
      });
    }

    if (!n1User || n1User.role !== "N1") {
      return {
        ok: false,
        status: 403,
        error: "Access denied. Valid N1 Department Head identity is required.",
      };
    }

    const sessionFacultyId = (session.teacher?.facultyId || "FAC-ENG").toUpperCase();
    const actorFacultyId = (facultyId || n1User.facultyId || "FAC-ENG").toUpperCase();

    if (actorFacultyId !== sessionFacultyId) {
      return {
        ok: false,
        status: 403,
        error: "Access denied. This session belongs to another faculty/department.",
      };
    }

    if (department) {
      const sessionDept = (
        session.module?.departement ||
        session.module?.specialty ||
        session.group?.specialty ||
        ""
      )
        .trim()
        .toLowerCase();
      if (sessionDept && department.toLowerCase() !== sessionDept) {
        return {
          ok: false,
          status: 403,
          error: "Access denied. This session belongs to another department.",
        };
      }
    }

    return { ok: true, actor: n1User };
  }

  return {
    ok: false,
    status: 403,
    error:
      "Access denied. Only the session's teacher (A2) or department head (N1) can export attendance.",
  };
}
