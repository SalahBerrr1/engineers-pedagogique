import {
  getDayIndex,
  getNowInAlgiers,
  parseSessionTimeRange,
} from "./sessionTime.js";

// Attendance time window constants (minutes)
export const OPEN_BEFORE_START_MINUTES = 10;
export const LATE_GRACE_AFTER_START_MINUTES = 15;
export const CLOSE_AFTER_END_MINUTES = 10;

export function formatMinutesAsHHMM(totalMinutes) {
  if (typeof totalMinutes !== "number" || !Number.isFinite(totalMinutes)) {
    return "";
  }
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Returns the UTC Date bounds [startUtc, endUtc) representing "today" in Africa/Algiers (UTC+1).
 * For example, at 2026-12-05 00:25 Africa/Algiers (2026-12-04 23:25 UTC),
 * startUtc is 2026-12-04T23:00:00.000Z and endUtc is 2026-12-05T23:00:00.000Z.
 */
export function getAlgiersTodayBoundsUtc(referenceDate = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Algiers",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(referenceDate);

    const year = Number(parts.find((p) => p.type === "year")?.value);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const day = Number(parts.find((p) => p.type === "day")?.value);

    if (
      Number.isFinite(year) &&
      Number.isFinite(month) &&
      Number.isFinite(day)
    ) {
      // Algeria is permanently UTC+1 (no DST)
      const startUtc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - 3600 * 1000);
      const endUtc = new Date(startUtc.getTime() + 24 * 3600 * 1000);
      return { startUtc, endUtc };
    }
  } catch {
    // fallback below
  }

  const startUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
      0,
      0,
      0
    ) -
      3600 * 1000
  );
  return { startUtc, endUtc: new Date(startUtc.getTime() + 24 * 3600 * 1000) };
}

/**
 * Pure function computing a session's attendance window status in Africa/Algiers.
 *
 * Status rules (for today's sessions):
 * - UPCOMING: now < start - 10 min (QR disabled, countdown shown)
 * - OPEN:     start - 10 min <= now <= start + 15 min AND !qrOpened (QR enabled)
 * - LIVE:     qrOpened AND now <= end + 10 min (QR enabled, refresh allowed)
 * - EXPIRED:  !qrOpened AND now > start + 15 min (or session.status === TEACHER_ABSENT)
 * - CLOSED:   qrOpened AND now > end + 10 min (QR disabled, read-only)
 */
export function getSessionStatus(
  session,
  now = getNowInAlgiers(),
  qrOpened = false
) {
  const { startMinutes, endMinutes } = parseSessionTimeRange(session?.time);
  const opensAtMinutes =
    startMinutes !== null ? startMinutes - OPEN_BEFORE_START_MINUTES : null;
  const expiresAtMinutes =
    startMinutes !== null
      ? startMinutes + LATE_GRACE_AFTER_START_MINUTES
      : null;
  const closesAtMinutes =
    endMinutes !== null ? endMinutes + CLOSE_AFTER_END_MINUTES : null;

  const base = {
    qrOpened: Boolean(qrOpened),
    startMinutes,
    endMinutes,
    opensAtMinutes,
    expiresAtMinutes,
    closesAtMinutes,
    opensAt: formatMinutesAsHHMM(opensAtMinutes),
    expiresAt: formatMinutesAsHHMM(expiresAtMinutes),
    closesAt: formatMinutesAsHHMM(closesAtMinutes),
    minutesUntilOpen: 0,
  };

  if (!session) {
    return { ...base, status: "CLOSED", isToday: false, canGenerateQr: false };
  }

  const sessionDayIdx = getDayIndex(session.day);
  const isToday =
    sessionDayIdx !== -1 &&
    typeof now?.weekdayIndex === "number" &&
    sessionDayIdx === now.weekdayIndex;

  if (!isToday) {
    const isFutureDay =
      sessionDayIdx !== -1 &&
      typeof now?.weekdayIndex === "number" &&
      sessionDayIdx > now.weekdayIndex;
    return {
      ...base,
      status: isFutureDay ? "UPCOMING" : "CLOSED",
      isToday: false,
      canGenerateQr: false,
    };
  }

  if (session.status === "TEACHER_ABSENT") {
    return {
      ...base,
      status: "EXPIRED",
      isToday: true,
      canGenerateQr: false,
    };
  }

  if (startMinutes === null || endMinutes === null) {
    return {
      ...base,
      status: "UPCOMING",
      isToday: true,
      canGenerateQr: false,
    };
  }

  const currentMinutes = now.minutes;

  if (qrOpened) {
    if (currentMinutes <= closesAtMinutes) {
      return {
        ...base,
        status: "LIVE",
        isToday: true,
        canGenerateQr: true,
      };
    }
    return {
      ...base,
      status: "CLOSED",
      isToday: true,
      canGenerateQr: false,
    };
  }

  // QR has never been opened
  if (currentMinutes < opensAtMinutes) {
    return {
      ...base,
      status: "UPCOMING",
      isToday: true,
      canGenerateQr: false,
      minutesUntilOpen: Math.max(1, opensAtMinutes - currentMinutes),
    };
  }

  if (currentMinutes <= expiresAtMinutes) {
    return {
      ...base,
      status: "OPEN",
      isToday: true,
      canGenerateQr: true,
    };
  }

  return {
    ...base,
    status: "EXPIRED",
    isToday: true,
    canGenerateQr: false,
  };
}
