export const ACADEMIC_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
];

export const WEEK_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const DAY_TO_INDEX = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const ALGIERS_TIMEZONE = "Africa/Algiers";

/**
 * Converts a "HH:mm" string to minutes since midnight.
 */
export function toMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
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
 * Maps a weekday name to its 0-based index (Sunday = 0 ... Thursday = 4 ... Saturday = 6).
 */
export function getDayIndex(dayStr) {
  const key = String(dayStr || "").trim().toLowerCase();
  return DAY_TO_INDEX[key] ?? -1;
}

/**
 * Extracts start/end times and minutes from a session time string like "08:00 - 09:30".
 */
export function parseSessionTimeRange(timeStr) {
  const parts = String(timeStr || "")
    .split("-")
    .map((p) => p.trim())
    .filter(Boolean);

  const startTime = parts[0] || "";
  const endTime = parts[1] || "";
  const startMinutes = toMinutes(startTime);
  const parsedEnd = toMinutes(endTime);
  const endMinutes =
    parsedEnd !== null
      ? parsedEnd
      : startMinutes !== null
        ? startMinutes + 90
        : null;

  return { startTime, endTime, startMinutes, endMinutes };
}

/**
 * Returns { weekdayIndex, dayName, minutes, isSimulated } in Africa/Algiers (UTC+1).
 * If DEMO_CLOCK_ENABLED === "true" and an override (or globalThis.__PUI_DEMO_CLOCK) is set,
 * returns the simulated time instead.
 */
export function getNowInAlgiers(override = null) {
  const demoEnabled =
    typeof process !== "undefined" &&
    process.env?.DEMO_CLOCK_ENABLED === "true";

  const activeOverride =
    override ||
    (demoEnabled && globalThis.__PUI_DEMO_CLOCK
      ? globalThis.__PUI_DEMO_CLOCK
      : null);

  if (activeOverride) {
    const idx =
      typeof activeOverride.weekdayIndex === "number"
        ? activeOverride.weekdayIndex
        : getDayIndex(activeOverride.day);
    const mins =
      typeof activeOverride.minutes === "number"
        ? activeOverride.minutes
        : toMinutes(activeOverride.time);

    if (idx >= 0 && idx <= 6 && mins !== null) {
      return {
        weekdayIndex: idx,
        dayName: WEEK_DAYS[idx],
        minutes: mins,
        isSimulated: true,
      };
    }
  }

  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: ALGIERS_TIMEZONE,
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);

    const weekday = parts.find((p) => p.type === "weekday")?.value || "";
    const rawHour = Number(parts.find((p) => p.type === "hour")?.value);
    const minute = Number(parts.find((p) => p.type === "minute")?.value);
    const hour = rawHour === 24 ? 0 : rawHour;
    const weekdayIndex = getDayIndex(weekday);

    if (
      weekdayIndex !== -1 &&
      Number.isFinite(hour) &&
      Number.isFinite(minute)
    ) {
      return {
        weekdayIndex,
        dayName: WEEK_DAYS[weekdayIndex],
        minutes: hour * 60 + minute,
        isSimulated: false,
      };
    }
  } catch {
    // Fallback to runtime local time if Intl timezone is unavailable
  }

  const fallbackIdx = now.getDay();
  return {
    weekdayIndex: fallbackIdx,
    dayName: WEEK_DAYS[fallbackIdx],
    minutes: now.getHours() * 60 + now.getMinutes(),
    isSimulated: false,
  };
}

/**
 * Classifies a session relative to `now` ({ weekdayIndex, minutes }).
 * Returns one of: "UPCOMING_LATER" | "IN_PROGRESS" | "ENDED" | "EARLIER_THIS_WEEK".
 * Week runs Sunday (0) to Thursday (4).
 */
export function classifySession(session, now = getNowInAlgiers()) {
  if (!session) return "EARLIER_THIS_WEEK";

  const sessionDayIdx = getDayIndex(session.day);
  if (sessionDayIdx === -1) return "UPCOMING_LATER";

  if (sessionDayIdx > now.weekdayIndex) {
    return "UPCOMING_LATER";
  }

  if (sessionDayIdx < now.weekdayIndex) {
    return "EARLIER_THIS_WEEK";
  }

  // Same weekday
  const { startMinutes, endMinutes } = parseSessionTimeRange(session.time);
  if (startMinutes === null) {
    return "UPCOMING_LATER";
  }

  if (now.minutes < startMinutes) {
    return "UPCOMING_LATER";
  }

  if (endMinutes !== null && now.minutes > endMinutes) {
    return "ENDED";
  }

  return "IN_PROGRESS";
}
