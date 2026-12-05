/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv/config");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

function generateWorkingSlots(startTime = "08:00", endTime = "17:00", sessionDuration = 90, breakDuration = 10, lunchDuration = 60) {
  const toMin = (hhmm) => {
    const [h, m] = String(hhmm || "").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const toHHMM = (mins) =>
    `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  const startMin = toMin(startTime);
  const endMin = toMin(endTime);
  if (startMin === null || endMin === null || endMin - startMin < sessionDuration) {
    return ["08:00 - 09:30", "09:40 - 11:10", "11:20 - 12:50", "14:00 - 15:30"];
  }
  const available = Math.max(0, endMin - startMin - lunchDuration);
  const maxSlots = Math.floor(available / Math.max(1, sessionDuration + breakDuration));
  const slots = [];
  let cur = startMin;
  let lunchDone = lunchDuration === 0;
  while (slots.length < maxSlots && cur + sessionDuration <= endMin) {
    const end = cur + sessionDuration;
    slots.push(`${toHHMM(cur)} - ${toHHMM(end)}`);
    cur = end + breakDuration;
    if (!lunchDone && end >= 12 * 60) {
      cur += lunchDuration;
      lunchDone = true;
    }
  }
  return slots.length > 0 ? slots : ["08:00 - 09:30", "09:40 - 11:10", "11:20 - 12:50", "14:00 - 15:30"];
}

async function main() {
  console.log("Enriching database with high-contrast chart & heatmap data...");

  const [config, rooms, modules, groups, teachers, students, n2Users] =
    await Promise.all([
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
      prisma.room.findMany({ orderBy: { id: "asc" } }),
      prisma.module.findMany({ orderBy: { id: "asc" } }),
      prisma.group.findMany({ orderBy: { id: "asc" } }),
      prisma.user.findMany({ where: { role: "TEACHER" }, orderBy: { id: "asc" } }),
      prisma.user.findMany({ where: { role: "STUDENT" }, include: { group: true }, orderBy: { id: "asc" } }),
      prisma.user.findMany({ where: { role: { in: ["N2", "DEAN"] } }, orderBy: { id: "asc" } }),
    ]);

  const deanUser = n2Users[0] || { id: null, email: "dean@pui.edu" };

  // 1. Give Room status a clear ~78% AVAILABLE vs ~22% MAINTENANCE ratio for Dean donut chart
  const maintTarget = Math.max(6, Math.round(rooms.length * 0.22));
  const currentMaint = rooms.filter((r) => r.status === "MAINTENANCE");
  if (currentMaint.length < maintTarget) {
    const toMark = rooms
      .filter((r) => r.status === "AVAILABLE")
      .slice(-1 * (maintTarget - currentMaint.length));
    for (const r of toMark) {
      await prisma.room.update({ where: { id: r.id }, data: { status: "MAINTENANCE" } });
    }
  }

  const activeRooms = await prisma.room.findMany({
    where: { status: "AVAILABLE" },
    orderBy: { id: "asc" },
  });
  const totalActive = activeRooms.length;

  // 2. Strong uneven RoomAttribution per department for Dean bar chart (tall -> short contrast)
  const deptQuotas = [
    { name: "Computer Science", target: 28 },
    { name: "Mathematics", target: 17 },
    { name: "Electronics", target: 10 },
    { name: "Physics", target: 5 },
    { name: "Software Engineering", target: 2 },
  ];
  const existingAttrs = await prisma.roomAttribution.findMany({
    select: { roomId: true, departmentId: true, semester: true },
  });
  const attrSet = new Set(existingAttrs.map((a) => `${a.roomId}:${a.departmentId}:${a.semester}`));

  for (const dq of deptQuotas) {
    let cur = existingAttrs.filter((a) => a.departmentId === dq.name).length;
    for (const semester of ["S1", "S2"]) {
      for (const r of rooms) {
        if (cur >= dq.target) break;
        const key = `${r.id}:${dq.name}:${semester}`;
        if (attrSet.has(key)) continue;
        attrSet.add(key);
        await prisma.roomAttribution.create({
          data: {
            roomId: r.id,
            departmentId: dq.name,
            semester,
            attributedById: deanUser.id || null,
          },
        });
        cur++;
      }
      if (cur >= dq.target) break;
    }
  }
  console.log("RoomAttribution contrast seeded.");

  // 3. High-contrast Room Occupancy Heatmap & Day Occupancy Sessions
  // Target occupancy % matrix per [dayIndex][slotIndex] (sharp peaks 85-92%, mid 45-65%, low 15-30%, quiet 0-5%)
  const workingDays =
    Array.isArray(config?.workingDays) && config.workingDays.length > 0
      ? config.workingDays
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const timeSlots = generateWorkingSlots(
    config?.startTime || "08:00",
    config?.endTime || "17:00",
    config?.sessionDuration ?? 90,
    config?.breakDuration ?? 10,
    config?.lunchDuration ?? 60
  );

  // Wave pattern: strong peaks and deep valleys across days and slots
  const pctMatrix = [
    [0.92, 0.78, 0.48, 0.22, 0.08], // Day 0: Very Busy morning -> tapers down
    [0.52, 0.88, 0.74, 0.35, 0.12], // Day 1: Mid-day peak
    [0.82, 0.58, 0.30, 0.14, 0.0],  // Day 2: Morning peak, quiet evening
    [0.34, 0.62, 0.44, 0.18, 0.05], // Day 3: Moderate hump
    [0.18, 0.28, 0.12, 0.0, 0.0],   // Day 4: Quiet day (ideal for rattrapage!)
    [0.75, 0.42, 0.15, 0.05, 0.0],  // Day 5 (if 6-7 working days)
    [0.08, 0.0, 0.0, 0.0, 0.0],     // Day 6 (if 7 working days)
  ];

  const existingNormalSessions = await prisma.session.findMany({
    where: { mode: "NORMAL", status: { not: "CANCELLED" }, roomId: { not: null } },
    select: { day: true, time: true, roomId: true },
  });
  const occupiedByCell = new Map();
  for (const s of existingNormalSessions) {
    const key = `${s.day}|${s.time}`;
    if (!occupiedByCell.has(key)) occupiedByCell.set(key, new Set());
    occupiedByCell.get(key).add(s.roomId);
  }

  let createdSessions = 0;
  for (let dIdx = 0; dIdx < workingDays.length; dIdx++) {
    const day = workingDays[dIdx];
    const dayPattern = pctMatrix[dIdx % pctMatrix.length];

    for (let sIdx = 0; sIdx < timeSlots.length; sIdx++) {
      const time = timeSlots[sIdx];
      const desiredPct = dayPattern[sIdx % dayPattern.length];
      const desiredRooms = Math.round(totalActive * desiredPct);
      const key = `${day}|${time}`;
      const busySet = occupiedByCell.get(key) || new Set();

      const freeRooms = activeRooms.filter((r) => !busySet.has(r.id));
      const needed = Math.max(0, desiredRooms - busySet.size);

      for (let k = 0; k < Math.min(needed, freeRooms.length); k++) {
        const room = freeRooms[k];
        const type = room.type === "AMPHI" ? "CM" : room.type === "LAB" ? "TP" : "TD";
        const idx = createdSessions + dIdx * 31 + sIdx * 13 + k;
        const mod = modules[idx % modules.length];
        const teacher = teachers[idx % teachers.length];
        const grp = type === "CM" ? null : groups[idx % groups.length];

        await prisma.session.create({
          data: {
            moduleId: mod.id,
            groupId: grp ? grp.id : null,
            teacherId: teacher.id,
            roomId: room.id,
            type,
            academicYear: config?.academicYear || "2025-2026",
            semester: config?.semester || "S1",
            day,
            time,
            mode: "NORMAL",
            status: k % 9 === 0 ? "TEACHER_ABSENT" : "PUBLISHED",
          },
        });
        busySet.add(room.id);
        createdSessions++;
      }
      occupiedByCell.set(key, busySet);
    }
  }
  console.log(`Added ${createdSessions} high-contrast sessions for heatmap & day occupancy.`);

  // 4. Rectorate (N3) Exclusion Requests Over Time + By Department (dramatic spikes & valleys)
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  // Clear dramatic wave: highs (12, 16, 14, 10) and lows (1, 2, 3) over the last 22 days
  const dailyWave = [
    { daysAgo: 21, count: 2 },
    { daysAgo: 19, count: 9 },
    { daysAgo: 17, count: 14 },
    { daysAgo: 15, count: 4 },
    { daysAgo: 13, count: 1 },
    { daysAgo: 11, count: 11 },
    { daysAgo: 9, count: 16 },
    { daysAgo: 7, count: 3 },
    { daysAgo: 5, count: 2 },
    { daysAgo: 3, count: 12 },
    { daysAgo: 1, count: 7 },
  ];

  // Weighted department distribution (big contrast between top & bottom departments)
  const weightedDepts = [
    "Computer Science", "Computer Science", "Computer Science", "Computer Science", "Computer Science", "Computer Science",
    "Mathematics", "Mathematics", "Mathematics", "Mathematics",
    "Electronics", "Electronics",
    "Physics",
  ];

  let emailAdded = 0;
  for (const point of dailyWave) {
    for (let j = 0; j < point.count; j++) {
      const dept = weightedDepts[(emailAdded + j) % weightedDepts.length];
      const st = students[(emailAdded + j) % students.length];
      await prisma.emailOutbox.create({
        data: {
          to: deanUser.email || "dean@pui.edu",
          subject: `Exclusion Request: ${dept} — ${st.name}`,
          body: `Department: ${dept}\nDepartment Head (N1) escalated an academic exclusion request for ${st.name} (${st.group?.name || dept}) after reaching 6 unjustified absences.`,
          sentAt: new Date(now - point.daysAgo * dayMs + j * 15 * 60 * 1000),
        },
      });
      emailAdded++;
    }
  }
  console.log(`Added ${emailAdded} high-contrast exclusion emails for Rectorate charts.`);

  console.log("High-contrast chart seeding complete!");
}

main()
  .catch((err) => {
    console.error("seed-visual-charts error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
