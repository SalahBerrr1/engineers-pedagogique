/**
 * Working days: Sunday (0), Monday (1), Tuesday (2), Wednesday (3), Thursday (4).
 * Friday (5) and Saturday (6) are excluded.
 * Example: Absent on Sunday -> +1 Mon, +2 Tue, +3 Wed at 23:59:59.999.
 */
export function calculateDeadline(absenceDate, workingDaysLimit = 3) {
  const deadline = new Date(absenceDate);
  let added = 0;

  while (added < workingDaysLimit) {
    deadline.setDate(deadline.getDate() + 1);
    const dayOfWeek = deadline.getDay();
    if (dayOfWeek !== 5 && dayOfWeek !== 6) {
      added += 1;
    }
  }

  deadline.setHours(23, 59, 59, 999);
  return deadline;
}

export function getRemainingWorkingDaysInfo(absenceDate, workingDaysLimit = 3) {
  const deadline = calculateDeadline(absenceDate, workingDaysLimit);
  const now = new Date();

  if (now > deadline) {
    return {
      deadline,
      isExpired: true,
      daysLeft: 0,
      label: "Deadline Passed",
    };
  }

  // Count working days between today and deadline
  const cursor = new Date(now);
  cursor.setHours(0, 0, 0, 0);
  const target = new Date(deadline);
  target.setHours(0, 0, 0, 0);

  let workingDaysLeft = 0;
  while (cursor < target) {
    cursor.setDate(cursor.getDate() + 1);
    const dow = cursor.getDay();
    if (dow !== 5 && dow !== 6) {
      workingDaysLeft += 1;
    }
  }

  return {
    deadline,
    isExpired: false,
    daysLeft: workingDaysLeft,
    label:
      workingDaysLeft === 0
        ? "Due today (23:59)"
        : `${workingDaysLeft} day${workingDaysLeft === 1 ? "" : "s"} left to justify`,
  };
}
