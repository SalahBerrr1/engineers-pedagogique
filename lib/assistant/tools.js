import { prisma } from "@/lib/prisma";
import { getServerNowInAlgiers } from "@/lib/demoClockServer";
import {
  ACADEMIC_DAYS,
  getDayIndex,
  parseSessionTimeRange,
  WEEK_DAYS,
} from "@/lib/sessionTime";
import {
  CLOSE_AFTER_END_MINUTES,
  getAlgiersTodayBoundsUtc,
  getSessionStatus,
  LATE_GRACE_AFTER_START_MINUTES,
  OPEN_BEFORE_START_MINUTES,
} from "@/lib/sessionWindow";
import { calculateDeadline } from "@/lib/justification";
import { searchUniversityDocs } from "@/lib/assistant/rag";

export function normalizeAssistantRole(rawRole) {
  const r = String(rawRole || "").trim().toUpperCase();
  if (r === "STUDENT" || r === "A1") return "STUDENT";
  if (r === "TEACHER" || r === "A2") return "TEACHER";
  if (r === "N1") return "N1";
  if (r === "N2" || r === "DEAN") return "N2";
  if (r === "N3" || r === "RECTORATE") return "N3";
  return null;
}

/**
 * All tool declarations keyed by tool name.
 * IMPORTANT: None of these expose userId, studentId, teacherId, or departmentId
 * parameters to Gemini; identity & scoping are strictly injected server-side.
 */
const ALL_DECLARATIONS = {
  // --- Student (A1) & Teacher (A2) ---
  get_my_timetable: {
    name: "get_my_timetable",
    description:
      "Retrieve the authenticated user's own class timetable (CM, TD, TP) for today, tomorrow, the whole week, or the next upcoming session.",
    parameters: {
      type: "OBJECT",
      properties: {
        range: {
          type: "STRING",
          enum: ["today", "tomorrow", "week", "next"],
          description:
            "Time range: 'today', 'tomorrow', 'week' (full weekly schedule), or 'next' (next upcoming session).",
        },
      },
      required: ["range"],
    },
  },
  get_my_exams: {
    name: "get_my_exams",
    description:
      "Retrieve the authenticated student's scheduled exam sessions (EMD / EXAM mode) with day, time, room, and teacher.",
    parameters: {
      type: "OBJECT",
      properties: {
        range: {
          type: "STRING",
          enum: ["next", "week", "all"],
          description:
            "Exam filter: 'next' (nearest upcoming exam), 'week', or 'all' scheduled exams.",
        },
      },
      required: ["range"],
    },
  },
  get_my_attendance: {
    name: "get_my_attendance",
    description:
      "Retrieve the authenticated student's own absence counts per course, total absences, and how many absences remain before the warning threshold and the exclusion threshold.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_attendance_rules: {
    name: "get_attendance_rules",
    description:
      "Retrieve the university's official attendance thresholds (warning and exclusion limits), QR window durations, and working-day rules from system settings.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_justification_guide: {
    name: "get_justification_guide",
    description:
      "Retrieve the official absence justification procedure, 3-working-day deadline rule (excluding Friday and Saturday), accepted file formats, and validation workflow.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_my_justifications: {
    name: "get_my_justifications",
    description:
      "Retrieve the authenticated student's own submitted absence justifications with their statuses (PENDING, ACCEPTED, REJECTED) and decision reasons.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  search_university_documents: {
    name: "search_university_documents",
    description:
      "Search official university regulation documents (attendance rules, justification procedure, exam procedure) for a given topic or question.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description:
            "Keywords or short question to search in the university regulation documents.",
        },
      },
      required: ["query"],
    },
  },

  // --- Teacher (A2) specific ---
  get_my_session_qr_status: {
    name: "get_my_session_qr_status",
    description:
      "Retrieve the authenticated teacher's sessions scheduled for today and their real-time QR attendance window status (UPCOMING, OPEN, LIVE, EXPIRED, CLOSED) in Africa/Algiers.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_my_resources: {
    name: "get_my_resources",
    description:
      "Retrieve the pedagogical course resources uploaded by the authenticated teacher.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_my_wishes: {
    name: "get_my_wishes",
    description:
      "Retrieve the authenticated teacher's 3 ranked teaching preferences (Fiches de vœux) and their status.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },

  // --- Department Head (N1) specific ---
  get_students_at_absence_threshold: {
    name: "get_students_at_absence_threshold",
    description:
      "Retrieve students in the N1 Department Head's own department who have reached the warning (5+) or exclusion (6+) absence thresholds.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_pending_justifications: {
    name: "get_pending_justifications",
    description:
      "Retrieve the count and list of pending absence justifications awaiting review by the N1 Department Head in their own department.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_timetable_status: {
    name: "get_timetable_status",
    description:
      "Retrieve the current timetable publication status (DRAFT, PUBLISHED, UNASSIGNED session counts, and active mode) for the N1 Department Head's department.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },

  // --- Dean (N2) specific ---
  get_rooms_overview: {
    name: "get_rooms_overview",
    description:
      "Retrieve campus rooms overview: total count, count by status (AVAILABLE vs MAINTENANCE), and room attributions per department.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  get_departments: {
    name: "get_departments",
    description:
      "Retrieve the list of university departments with their codes and attached faculties.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },

  // --- Rectorate (N3) specific ---
  get_exclusion_requests: {
    name: "get_exclusion_requests",
    description:
      "Retrieve exclusion request notifications received in the EmailOutbox along with student, department, date, and status.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
};

export const ROLE_ALLOWED_TOOLS = {
  STUDENT: [
    "get_my_timetable",
    "get_my_exams",
    "get_my_attendance",
    "get_attendance_rules",
    "get_justification_guide",
    "get_my_justifications",
    "search_university_documents",
  ],
  TEACHER: [
    "get_my_timetable",
    "get_my_session_qr_status",
    "get_my_resources",
    "get_my_wishes",
    "get_attendance_rules",
    "search_university_documents",
  ],
  N1: [
    "get_students_at_absence_threshold",
    "get_pending_justifications",
    "get_timetable_status",
    "get_attendance_rules",
    "search_university_documents",
  ],
  N2: ["get_rooms_overview", "get_departments", "search_university_documents"],
  N3: ["get_exclusion_requests", "search_university_documents"],
};

export function getToolsForRole(role) {
  const normalized = normalizeAssistantRole(role);
  const allowed = ROLE_ALLOWED_TOOLS[normalized] || [];
  return allowed.map((name) => ALL_DECLARATIONS[name]).filter(Boolean);
}

// Keep backward-compatible export for any existing imports
export const TOOL_DECLARATIONS = getToolsForRole("STUDENT");

function sortSessionsBySchedule(list) {
  return [...list].sort((a, b) => {
    const dayDiff = getDayIndex(a.day) - getDayIndex(b.day);
    if (dayDiff !== 0) return dayDiff;
    const startA = parseSessionTimeRange(a.time).startMinutes ?? 9999;
    const startB = parseSessionTimeRange(b.time).startMinutes ?? 9999;
    return startA - startB;
  });
}

function formatSessionRow(sess) {
  return {
    course: sess.module?.name || `Module #${sess.moduleId}`,
    type: sess.type,
    day: sess.day || "Non défini",
    time: sess.time || "Non défini",
    room: sess.room?.code || "Salle non assignée",
    group: sess.group?.name || "Toute la promotion (CM)",
    teacher: sess.teacher?.name || "Enseignant",
    mode: sess.mode,
  };
}

// --- Shared / Student (A1) & Teacher (A2) Implementations ---

async function getMyTimetable(actor, args) {
  const validRanges = ["today", "tomorrow", "week", "next"];
  const range = validRanges.includes(args?.range) ? args.range : "week";
  const now = await getServerNowInAlgiers();

  let whereFilter = {};
  let groupLabel = null;

  if (actor.role === "TEACHER") {
    whereFilter = { teacherId: actor.id };
  } else {
    const student = await prisma.user.findUnique({
      where: { id: actor.id },
      include: { group: true },
    });
    if (!student) return { range, sessions: [] };
    groupLabel = student.group?.name || "Non assigné";
    whereFilter = student.groupId
      ? { OR: [{ groupId: student.groupId }, { groupId: null }] }
      : {};
  }

  const rawSessions = await prisma.session.findMany({
    where: {
      ...whereFilter,
      mode: { in: ["NORMAL", "RAMADAN"] },
      status: { in: ["PUBLISHED", "DRAFT"] },
      day: { not: null },
    },
    include: {
      module: true,
      room: true,
      group: true,
      teacher: { select: { name: true } },
    },
  });

  const sorted = sortSessionsBySchedule(rawSessions);
  const todayIdx = now.weekdayIndex;
  const tomorrowIdx = (todayIdx + 1) % 7;

  let filtered = sorted;
  if (range === "today") {
    filtered = sorted.filter((s) => getDayIndex(s.day) === todayIdx);
  } else if (range === "tomorrow") {
    filtered = sorted.filter((s) => getDayIndex(s.day) === tomorrowIdx);
  } else if (range === "next") {
    const upcoming = sorted.find((s) => {
      const idx = getDayIndex(s.day);
      if (idx > todayIdx) return true;
      if (idx === todayIdx) {
        const start = parseSessionTimeRange(s.time).startMinutes;
        return start !== null && start >= now.minutes;
      }
      return false;
    });
    filtered = upcoming ? [upcoming] : sorted.slice(0, 1);
  }

  return {
    range,
    today: now.dayName,
    tomorrow: WEEK_DAYS[tomorrowIdx],
    ...(groupLabel ? { group: groupLabel } : {}),
    sessions: filtered.map(formatSessionRow),
  };
}

async function getMyExams(actor, args) {
  const validRanges = ["next", "week", "all"];
  const range = validRanges.includes(args?.range) ? args.range : "all";

  const student = await prisma.user.findUnique({
    where: { id: actor.id },
    include: { group: true },
  });
  if (!student) return { range, exams: [], group: null };

  const now = await getServerNowInAlgiers();
  const groupFilter = student.groupId
    ? { OR: [{ groupId: student.groupId }, { groupId: null }] }
    : {};

  const rawExams = await prisma.session.findMany({
    where: {
      ...groupFilter,
      mode: "EXAM",
      status: { notIn: ["CANCELLED", "UNASSIGNED"] },
    },
    include: {
      module: true,
      room: true,
      teacher: { select: { name: true } },
    },
  });

  const sorted = sortSessionsBySchedule(rawExams);
  let selected = sorted;

  if (range === "next" && sorted.length > 0) {
    const upcoming = sorted.find((s) => {
      const idx = getDayIndex(s.day);
      if (idx > now.weekdayIndex) return true;
      if (idx === now.weekdayIndex) {
        const start = parseSessionTimeRange(s.time).startMinutes;
        return start !== null && start >= now.minutes;
      }
      return false;
    });
    selected = upcoming ? [upcoming] : [sorted[0]];
  }

  return {
    range,
    today: now.dayName,
    group: student.group?.name || "Non assigné",
    exams: selected.map((e) => ({
      course: e.module?.name || `Module #${e.moduleId}`,
      day: e.day || "À confirmer",
      time: e.time || "À confirmer",
      room: e.room?.code || "Salle non assignée",
      teacher: e.teacher?.name || "Enseignant",
      semester: e.semester,
      academicYear: e.academicYear,
    })),
  };
}

async function getMyAttendance(actor) {
  const [setting, records] = await Promise.all([
    prisma.systemSetting.findFirst({ orderBy: { id: "asc" } }),
    prisma.attendanceRecord.findMany({
      where: { studentId: actor.id },
      include: {
        justification: { select: { status: true } },
        attendanceSession: {
          select: {
            status: true,
            session: {
              select: { module: { select: { name: true } } },
            },
          },
        },
      },
    }),
  ]);

  const exclusionThreshold = setting?.absenceLimit ?? 6;
  const warningThreshold = Math.max(1, exclusionThreshold - 1);

  const presentCount = records.filter((r) => r.status === "PRESENT").length;
  const closedAbsences = records.filter(
    (r) => r.status === "ABSENT" && r.attendanceSession?.status === "CLOSED"
  );

  const perCourseMap = new Map();
  for (const rec of closedAbsences) {
    const courseName =
      rec.attendanceSession?.session?.module?.name || "Séance de cours";
    perCourseMap.set(courseName, (perCourseMap.get(courseName) || 0) + 1);
  }

  const totalAbsences = closedAbsences.length;

  return {
    totalPresent: presentCount,
    totalAbsences,
    warningThreshold,
    exclusionThreshold,
    absencesLeftBeforeWarning: Math.max(0, warningThreshold - totalAbsences),
    absencesLeftBeforeExclusion: Math.max(0, exclusionThreshold - totalAbsences),
    byCourse: Array.from(perCourseMap.entries()).map(([course, absences]) => ({
      course,
      absences,
    })),
  };
}

async function getAttendanceRules() {
  const setting = await prisma.systemSetting.findFirst({
    orderBy: { id: "asc" },
  });
  const exclusionThreshold = setting?.absenceLimit ?? 6;
  const warningThreshold = Math.max(1, exclusionThreshold - 1);
  const justificationWorkingDays = setting?.justificationDays ?? 3;

  return {
    warningThreshold,
    exclusionThreshold,
    justificationWorkingDays,
    workingDays: ACADEMIC_DAYS,
    weekendDays: ["Friday", "Saturday"],
    timezone: "Africa/Algiers (UTC+1)",
    qrWindow: {
      opensBeforeStartMinutes: OPEN_BEFORE_START_MINUTES,
      teacherLateGraceMinutes: LATE_GRACE_AFTER_START_MINUTES,
      closesAfterEndMinutes: CLOSE_AFTER_END_MINUTES,
      qrTokenRefreshSeconds: 20,
    },
  };
}

async function getJustificationGuide() {
  const setting = await prisma.systemSetting.findFirst({
    orderBy: { id: "asc" },
  });
  const justificationWorkingDays = setting?.justificationDays ?? 3;
  const exampleDeadline = calculateDeadline(
    new Date(),
    justificationWorkingDays
  );

  return {
    deadlineWorkingDays: justificationWorkingDays,
    workingDays: ACADEMIC_DAYS,
    excludedWeekendDays: ["Friday", "Saturday"],
    exampleDeadlineIfAbsentToday: exampleDeadline.toISOString().slice(0, 10),
    acceptedFormats: ["PDF", "PNG", "JPG", "JPEG", "WEBP"],
    whereToSubmit:
      "Tableau de bord étudiant → section « Mes Absences & Justificatifs » (cliquer sur l'absence concernée).",
    reviewerRole: "Chef de Département (N1)",
    possibleStatuses: ["PENDING", "ACCEPTED", "REJECTED"],
  };
}

async function getMyJustifications(actor) {
  const rows = await prisma.justification.findMany({
    where: { attendanceRecord: { studentId: actor.id } },
    include: {
      attendanceRecord: {
        select: {
          scannedAt: true,
          attendanceSession: {
            select: {
              session: {
                select: {
                  day: true,
                  time: true,
                  module: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    count: rows.length,
    justifications: rows.map((j) => ({
      id: j.id,
      module:
        j.attendanceRecord?.attendanceSession?.session?.module?.name ||
        "Module",
      absenceDate: j.attendanceRecord?.scannedAt
        ? new Date(j.attendanceRecord.scannedAt).toISOString().slice(0, 10)
        : null,
      status: j.status,
      comment: j.comment || null,
      decisionReason: j.decisionReason || null,
      fileName: j.fileName || null,
      submittedAt: new Date(j.createdAt).toISOString().slice(0, 10),
    })),
  };
}

// --- Teacher (A2) Implementations ---

async function getMySessionQrStatus(actor) {
  const now = await getServerNowInAlgiers();
  const { startUtc, endUtc } = getAlgiersTodayBoundsUtc();

  const sessions = await prisma.session.findMany({
    where: {
      teacherId: actor.id,
      day: { equals: now.dayName, mode: "insensitive" },
      status: { notIn: ["CANCELLED", "UNASSIGNED"] },
    },
    include: {
      module: true,
      group: true,
      room: true,
      attendanceSessions: {
        where: { expiresAt: { gte: startUtc, lt: endUtc } },
        select: { id: true, status: true },
        orderBy: { id: "desc" },
      },
    },
  });

  const formatted = sortSessionsBySchedule(sessions).map((sess) => {
    const qrOpened = (sess.attendanceSessions?.length || 0) > 0;
    const win = getSessionStatus(sess, now, qrOpened);
    return {
      sessionId: sess.id,
      course: sess.module?.name || `Module #${sess.moduleId}`,
      group: sess.group?.name || "Toute la promotion (CM)",
      time: sess.time || "—",
      room: sess.room?.code || "Non assignée",
      status: win.status,
      qrOpened,
      window: {
        opensAt: win.opensAt,
        expiresAt: win.expiresAt,
        closesAt: win.closesAt,
        minutesUntilOpen: win.minutesUntilOpen,
      },
    };
  });

  return {
    today: now.dayName,
    count: formatted.length,
    sessions: formatted,
  };
}

async function getMyResources(actor) {
  const rows = await prisma.resource.findMany({
    where: { uploadedById: actor.id },
    include: { module: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return {
    count: rows.length,
    resources: rows.map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      version: r.version,
      module: r.module?.name || "Module",
      fileName: r.fileName,
      isPublic: r.isPublic,
      uploadedAt: new Date(r.createdAt).toISOString().slice(0, 10),
    })),
  };
}

async function getMyWishes(actor) {
  const rows = await prisma.wish.findMany({
    where: { teacherId: actor.id },
    include: { module: { select: { name: true, specialty: true, year: true } } },
    orderBy: { rank: "asc" },
  });

  return {
    submittedCount: rows.length,
    status: rows.length >= 3 ? "Soumis (3/3)" : rows.length > 0 ? `Partiel (${rows.length}/3)` : "Non soumis",
    wishes: rows.map((w) => ({
      rank: w.rank,
      module: w.module?.name || `Module #${w.moduleId}`,
      specialty: w.module?.specialty || null,
      year: w.module?.year || null,
    })),
  };
}

// --- Department Head (N1) Implementations (strictly scoped to N1's faculty/department) ---

async function getStudentsAtAbsenceThreshold(actor) {
  const facultyId = actor.facultyId || "FAC-ENG";
  const [setting, students] = await Promise.all([
    prisma.systemSetting.findFirst({ orderBy: { id: "asc" } }),
    prisma.user.findMany({
      where: { role: "STUDENT", facultyId },
      include: {
        group: true,
        attendanceRecords: {
          where: {
            status: "ABSENT",
            attendanceSession: { status: "CLOSED" },
          },
          select: { id: true },
        },
        exclusionRequests: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true },
        },
      },
      orderBy: { name: "asc" },
    }),
  ]);

  const exclusionThreshold = setting?.absenceLimit ?? 6;
  const warningThreshold = Math.max(1, exclusionThreshold - 1);

  const atWarning = [];
  const atExclusion = [];

  for (const s of students) {
    const count = s.attendanceRecords.length;
    if (count >= warningThreshold) {
      const entry = {
        name: s.name,
        email: s.email,
        group: s.group?.name || "Non assigné",
        specialty: s.group?.specialty || "Général",
        absences: count,
        exclusionStatus: s.exclusionRequests[0]?.status || null,
      };
      if (count >= exclusionThreshold) {
        atExclusion.push(entry);
      } else {
        atWarning.push(entry);
      }
    }
  }

  return {
    facultyId,
    warningThreshold,
    exclusionThreshold,
    atWarningCount: atWarning.length,
    atExclusionCount: atExclusion.length,
    atWarning,
    atExclusion,
  };
}

async function getPendingJustifications(actor) {
  const facultyId = actor.facultyId || "FAC-ENG";
  const rows = await prisma.justification.findMany({
    where: {
      status: "PENDING",
      attendanceRecord: {
        student: { facultyId },
      },
    },
    include: {
      attendanceRecord: {
        select: {
          scannedAt: true,
          student: {
            select: { name: true, email: true, group: { select: { name: true } } },
          },
          attendanceSession: {
            select: {
              session: {
                select: { module: { select: { name: true } } },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    count: rows.length,
    justifications: rows.map((j) => ({
      id: j.id,
      studentName: j.attendanceRecord?.student?.name || "Étudiant",
      group: j.attendanceRecord?.student?.group?.name || "Non assigné",
      module:
        j.attendanceRecord?.attendanceSession?.session?.module?.name ||
        "Module",
      absenceDate: j.attendanceRecord?.scannedAt
        ? new Date(j.attendanceRecord.scannedAt).toISOString().slice(0, 10)
        : null,
      comment: j.comment || null,
      submittedAt: new Date(j.createdAt).toISOString().slice(0, 10),
    })),
  };
}

async function getTimetableStatus(actor) {
  const facultyId = actor.facultyId || "FAC-ENG";
  const [config, sessions] = await Promise.all([
    prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
    prisma.session.findMany({
      where: {
        teacher: { facultyId },
      },
      select: { status: true, mode: true },
    }),
  ]);

  const counts = {
    PUBLISHED: 0,
    DRAFT: 0,
    UNASSIGNED: 0,
    CANCELLED: 0,
    TEACHER_ABSENT: 0,
  };

  for (const s of sessions) {
    if (counts[s.status] !== undefined) {
      counts[s.status] += 1;
    }
  }

  const overallStatus =
    counts.PUBLISHED > 0 && counts.DRAFT === 0
      ? "PUBLISHED"
      : counts.PUBLISHED > 0 && counts.DRAFT > 0
        ? "PARTIALLY_PUBLISHED"
        : "DRAFT";

  return {
    department: config?.department || "Computer Science",
    academicYear: config?.academicYear || "2025-2026",
    semester: config?.semester || "S1",
    activeMode: config?.mode || "NORMAL",
    overallStatus,
    totalSessions: sessions.length,
    publishedCount: counts.PUBLISHED,
    draftCount: counts.DRAFT,
    unassignedCount: counts.UNASSIGNED,
    teacherAbsentCount: counts.TEACHER_ABSENT,
  };
}

// --- Dean (N2) Implementations ---

async function getRoomsOverview() {
  const [rooms, departments, attributions] = await Promise.all([
    prisma.room.findMany({ orderBy: { code: "asc" } }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.roomAttribution.findMany({
      include: { room: { select: { id: true, code: true, status: true, type: true } } },
    }),
  ]);

  const available = rooms.filter((r) => r.status === "AVAILABLE");
  const maintenance = rooms.filter((r) => r.status === "MAINTENANCE");

  // Match /api/n2/stats exactly: seed all departments, then aggregate attributions
  const deptMap = new Map();
  for (const d of departments) {
    deptMap.set(d.name, {
      department: d.name,
      count: 0,
      maintenance: 0,
      rooms: [],
    });
  }

  const attributedRoomIds = new Set();
  for (const attr of attributions) {
    const deptName = attr.departmentId || "Unassigned";
    if (!deptMap.has(deptName)) {
      deptMap.set(deptName, {
        department: deptName,
        count: 0,
        maintenance: 0,
        rooms: [],
      });
    }
    const entry = deptMap.get(deptName);
    entry.count += 1;
    if (attr.room?.status === "MAINTENANCE") {
      entry.maintenance += 1;
    }
    entry.rooms.push(attr.room?.code || `Room #${attr.roomId}`);
    if (attr.roomId) attributedRoomIds.add(attr.roomId);
  }

  const unattributedRooms = rooms.filter((r) => !attributedRoomIds.has(r.id));

  const roomsPerDepartment = Array.from(deptMap.values()).sort(
    (a, b) => b.count - a.count || a.department.localeCompare(b.department)
  );

  return {
    totalRooms: rooms.length,
    availableCount: available.length,
    maintenanceCount: maintenance.length,
    departmentsCount: departments.length,
    unattributedRoomsCount: unattributedRooms.length,
    unattributedRooms: unattributedRooms.map((r) => ({
      code: r.code,
      status: r.status,
      type: r.type,
      capacity: r.capacity,
    })),
    maintenanceRooms: maintenance.map((r) => ({
      code: r.code,
      type: r.type,
      capacity: r.capacity,
    })),
    roomsPerDepartment,
  };
}

async function getDepartments() {
  const rows = await prisma.department.findMany({
    orderBy: { name: "asc" },
  });

  return {
    count: rows.length,
    departments: rows.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      facultyId: d.facultyId,
    })),
  };
}

// --- Rectorate (N3) Implementations ---

async function getExclusionRequests() {
  const [emails, exclusionRows] = await Promise.all([
    prisma.emailOutbox.findMany({
      where: {
        OR: [
          { subject: { contains: "Exclusion", mode: "insensitive" } },
          { body: { contains: "exclusion", mode: "insensitive" } },
        ],
      },
      orderBy: { sentAt: "desc" },
      take: 30,
    }),
    prisma.exclusionRequest.findMany({
      include: {
        student: {
          select: {
            name: true,
            email: true,
            facultyId: true,
            group: { select: { name: true, specialty: true } },
          },
        },
        decidedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return {
    emailNotificationsCount: emails.length,
    exclusionRequestsCount: exclusionRows.length,
    emails: emails.map((e) => ({
      id: e.id,
      to: e.to,
      subject: e.subject,
      body: e.body,
      sentAt: new Date(e.sentAt).toISOString().slice(0, 10),
    })),
    requests: exclusionRows.map((r) => ({
      id: r.id,
      student: r.student?.name || "Étudiant",
      email: r.student?.email || "",
      department: r.student?.group?.specialty || "Informatique",
      group: r.student?.group?.name || "Non assigné",
      reason: r.reason,
      status: r.status,
      decidedBy: r.decidedBy?.name || null,
      date: new Date(r.createdAt).toISOString().slice(0, 10),
    })),
  };
}

// --- RAG Document Search ---

async function searchUniversityDocumentsTool(args) {
  const query = String(args?.query || "").trim();
  if (!query) {
    return { found: false, documents: [] };
  }
  const docs = searchUniversityDocs(query, 3);
  return {
    found: docs.length > 0,
    documents: docs,
  };
}

/**
 * Execute a strictly read-only tool with double RBAC enforcement.
 * `actor` MUST come from the authenticated server session: { id, role, email, facultyId }.
 */
export async function executeAssistantTool(name, args, actorOrStudentId) {
  const actor =
    typeof actorOrStudentId === "number"
      ? { id: actorOrStudentId, role: "STUDENT", facultyId: "FAC-ENG" }
      : {
          ...actorOrStudentId,
          role: normalizeAssistantRole(actorOrStudentId?.role),
        };

  const allowed = ROLE_ALLOWED_TOOLS[actor.role] || [];
  if (!allowed.includes(name)) {
    return {
      ok: false,
      result: { error: `Tool "${name}" is not allowed for role ${actor.role}.` },
      sources: [],
    };
  }

  switch (name) {
    case "get_my_timetable":
      return { ok: true, result: await getMyTimetable(actor, args), sources: [] };
    case "get_my_exams":
      return { ok: true, result: await getMyExams(actor, args), sources: [] };
    case "get_my_attendance":
      return { ok: true, result: await getMyAttendance(actor), sources: [] };
    case "get_attendance_rules":
      return { ok: true, result: await getAttendanceRules(), sources: [] };
    case "get_justification_guide":
      return { ok: true, result: await getJustificationGuide(), sources: [] };
    case "get_my_justifications":
      return { ok: true, result: await getMyJustifications(actor), sources: [] };
    case "get_my_session_qr_status":
      return { ok: true, result: await getMySessionQrStatus(actor), sources: [] };
    case "get_my_resources":
      return { ok: true, result: await getMyResources(actor), sources: [] };
    case "get_my_wishes":
      return { ok: true, result: await getMyWishes(actor), sources: [] };
    case "get_students_at_absence_threshold":
      return {
        ok: true,
        result: await getStudentsAtAbsenceThreshold(actor),
        sources: [],
      };
    case "get_pending_justifications":
      return {
        ok: true,
        result: await getPendingJustifications(actor),
        sources: [],
      };
    case "get_timetable_status":
      return { ok: true, result: await getTimetableStatus(actor), sources: [] };
    case "get_rooms_overview":
      return { ok: true, result: await getRoomsOverview(), sources: [] };
    case "get_departments":
      return { ok: true, result: await getDepartments(), sources: [] };
    case "get_exclusion_requests":
      return { ok: true, result: await getExclusionRequests(), sources: [] };
    case "search_university_documents": {
      const res = await searchUniversityDocumentsTool(args);
      return {
        ok: true,
        result: res,
        sources: (res.documents || []).map((d) => ({
          title: d.title,
          section: d.section,
        })),
      };
    }
    default:
      return {
        ok: false,
        result: { error: `Unknown tool: ${name}` },
        sources: [],
      };
  }
}
