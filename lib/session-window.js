export const DAY_INDEX = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const DAY_INDEX_LOWER = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export function parseClockMinutes(clockStr) {
  if (!clockStr || typeof clockStr !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(clockStr.trim());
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

/**
 * Evaluates a session's attendance window against todayIndex (0=Sunday..6=Saturday)
 * and current clock time in minutes.
 */
export function getSessionAttendanceWindowState(session, now = new Date()) {
  if (!session) {
    return {
      state: "PAST",
      badge: "Past Session",
      label: "Past Session",
      tone: "gray",
      canTakeAttendance: false,
      isToday: false,
    };
  }

  if (session.status === "TEACHER_ABSENT") {
    return {
      state: "EXPIRED",
      badge: "Expired",
      label: "Expired",
      tone: "red",
      canTakeAttendance: false,
      isToday: false,
    };
  }

  const todayIndex = now.getDay();
  const rawDay = String(session.day || "").trim();
  const sessionIndex = DAY_INDEX[rawDay] ?? DAY_INDEX_LOWER[rawDay.toLowerCase()];

  if (sessionIndex === undefined) {
    return {
      state: "UPCOMING",
      badge: "Upcoming",
      label: "Upcoming",
      tone: "blue",
      canTakeAttendance: false,
      isToday: false,
    };
  }

  // Future day this week
  if (sessionIndex > todayIndex) {
    return {
      state: "UPCOMING",
      badge: "Upcoming",
      label: `Starts on ${rawDay}`,
      tone: "blue",
      canTakeAttendance: false,
      isToday: false,
    };
  }

  // Past day this week
  if (sessionIndex < todayIndex) {
    return {
      state: "PAST",
      badge: "Past Session",
      label: "Past Session",
      tone: "gray",
      canTakeAttendance: false,
      isToday: false,
    };
  }

  // Today: compare currentTime in minutes against startTime and startTime + 15 mins
  const startPart = String(session.time || "").split("-")[0]?.trim();
  const startMinutes = parseClockMinutes(startPart);
  if (startMinutes === null) {
    return {
      state: "UPCOMING_TODAY",
      badge: "Upcoming Today",
      label: "Upcoming Today",
      tone: "blue",
      canTakeAttendance: false,
      isToday: true,
    };
  }

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  if (currentMinutes < startMinutes) {
    return {
      state: "UPCOMING_TODAY",
      badge: "Upcoming Today",
      label: "Upcoming Today",
      tone: "blue",
      canTakeAttendance: false,
      isToday: true,
    };
  }

  if (currentMinutes <= startMinutes + 15) {
    return {
      state: "LIVE",
      badge: "Live",
      label: "Take Attendance",
      tone: "green",
      canTakeAttendance: true,
      isToday: true,
    };
  }

  return {
    state: "EXPIRED",
    badge: "Expired",
    label: "Expired",
    tone: "red",
    canTakeAttendance: false,
    isToday: true,
  };
}
