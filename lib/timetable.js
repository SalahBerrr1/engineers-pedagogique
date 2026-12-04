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
 * Generates 90-minute teaching slots (with 30-min intervals, i.e. 120-min step)
 * that fit completely inside [startTime, endTime].
 * Example: 08:00 to 12:00 -> ["08:00 - 09:30", "10:00 - 11:30"]
 */
export function generateWorkingTimeSlots(startTime = "08:00", endTime = "17:00") {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null || endMin - startMin < 90) {
    return [];
  }

  const slots = [];
  const duration = 90;
  const step = 120;

  for (let current = startMin; current + duration <= endMin; current += step) {
    const slotEnd = current + duration;
    const label = `${formatMinutesToHHMM(current)} - ${formatMinutesToHHMM(slotEnd)}`;
    slots.push({
      time: label,
      is_morning: current < 12 * 60,
      is_late_afternoon: current >= 15 * 60,
    });
  }

  return slots;
}

/**
 * Calculates theoretical weekly capacity:
 * dailyMinutes = (endTime - startTime) - 30 (lunch break)
 * slotsPerDay = Math.floor(dailyMinutes / 90)
 * maxWeeklyCapacity = slotsPerDay * workingDaysCount
 */
export function calculateMaxWeeklyCapacity(
  startTime = "08:00",
  endTime = "17:00",
  workingDaysCount = 5
) {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null || workingDaysCount <= 0) {
    return 0;
  }

  const dailyMinutes = Math.max(0, endMin - startMin - 30);
  const slotsPerDay = Math.floor(dailyMinutes / 90);
  return slotsPerDay * workingDaysCount;
}
