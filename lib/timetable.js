export const ALL_WEEK_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function parseTimeToMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Generates teaching slots dynamically based on startTime, endTime,
 * sessionDuration (mins), breakDuration (mins), and lunchDuration (mins).
 */
export function generateWorkingTimeSlots(
  startTime = "08:00",
  endTime = "17:00",
  options = {}
) {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const sessionDuration = Math.max(15, Number(options.sessionDuration) || 90);
  const breakDuration = Math.max(0, Number(options.breakDuration ?? 10));
  const lunchDuration = Math.max(0, Number(options.lunchDuration ?? 60));

  if (
    startMin === null ||
    endMin === null ||
    endMin - startMin < sessionDuration
  ) {
    return [];
  }

  const availableMinutes = Math.max(0, endMin - startMin - lunchDuration);
  const slotSize = Math.max(1, sessionDuration + breakDuration);
  const maxSlotsPerDay = Math.floor(availableMinutes / slotSize);
  if (maxSlotsPerDay <= 0) {
    return [];
  }

  const slots = [];
  let current = startMin;
  let lunchApplied = lunchDuration === 0;
  const noonMinutes = 12 * 60;

  while (
    slots.length < maxSlotsPerDay &&
    current + sessionDuration <= endMin
  ) {
    const slotEnd = current + sessionDuration;
    const label = `${formatMinutesToHHMM(current)} - ${formatMinutesToHHMM(slotEnd)}`;
    slots.push({
      time: label,
      is_morning: current < noonMinutes,
      is_late_afternoon: current >= 15 * 60,
    });

    current = slotEnd + breakDuration;

    if (!lunchApplied && slotEnd >= noonMinutes) {
      current += lunchDuration;
      lunchApplied = true;
    }
  }

  return slots;
}

/**
 * Calculates theoretical weekly capacity:
 * Available Minutes = (End Time - Start Time) - Lunch Break
 * Slot Size = Session Duration + Break Between Sessions
 * Max Slots Per Day = Math.floor(Available Minutes / Slot Size)
 * Max Weekly Capacity = Max Slots Per Day * Working Days
 */
export function calculateMaxWeeklyCapacity(
  startTime = "08:00",
  endTime = "17:00",
  workingDaysCount = 5,
  options = {}
) {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null || workingDaysCount <= 0) {
    return 0;
  }

  const sessionDuration = Math.max(15, Number(options.sessionDuration) || 90);
  const breakDuration = Math.max(0, Number(options.breakDuration ?? 10));
  const lunchDuration = Math.max(0, Number(options.lunchDuration ?? 60));

  const availableMinutes = Math.max(0, endMin - startMin - lunchDuration);
  const slotSize = Math.max(1, sessionDuration + breakDuration);
  const slotsPerDay = Math.floor(availableMinutes / slotSize);
  return slotsPerDay * workingDaysCount;
}
