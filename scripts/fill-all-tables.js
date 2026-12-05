/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv/config");
const crypto = require("crypto");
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
    return ["08:00 - 09:30", "09:40 - 11:10", "11:20 - 12:50", "14:00 - 15:30", "15:40 - 17:10"];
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

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(plain), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

// Deterministic target between 42 and 56 per table so every table lands cleanly in [40, 60]
function targetFor(seedNum) {
  return 42 + ((seedNum * 7) % 15); // 42..56
}

async function main() {
  console.log("Filling all 33 database tables to 40–60 rows each...");

  const defaultHashedPw = hashPassword("password123");
  const faculties = ["FAC-ENG", "FAC-SCI", "FAC-TECH", "FAC-MATH", "FAC-INFO"];
  const specialties = ["CS", "Math", "Physics", "Electronics", "Software"];
  const levels = ["L1", "L2", "L3", "M1", "M2"];
  const activeCfg = await prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } });
  const days =
    Array.isArray(activeCfg?.workingDays) && activeCfg.workingDays.length > 0
      ? activeCfg.workingDays
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const timeSlots = generateWorkingSlots(
    activeCfg?.startTime || "08:00",
    activeCfg?.endTime || "17:00",
    activeCfg?.sessionDuration ?? 90,
    activeCfg?.breakDuration ?? 10,
    activeCfg?.lunchDuration ?? 60
  );

  // 0. Faculty (unique: code, name)
  {
    let count = await prisma.faculty.count();
    const target = targetFor(34);
    const coreFaculties = [
      { code: "FAC-ENG", name: "Faculty of Engineering & Computer Science", deanName: "Prof. Mourad Benali" },
      { code: "FAC-SCI", name: "Faculty of Exact Sciences", deanName: "Prof. Nadia Khelifi" },
      { code: "FAC-TECH", name: "Faculty of Technology", deanName: "Prof. Karim Mansouri" },
      { code: "FAC-MATH", name: "Faculty of Mathematics", deanName: "Prof. Amine Alami" },
      { code: "FAC-INFO", name: "Faculty of Informatics", deanName: "Prof. Samira Haddad" },
      { code: "FAC-ECO", name: "Faculty of Economics & Management", deanName: "Prof. Youssef Toumi" },
    ];
    for (const f of coreFaculties) {
      if (count >= target) break;
      const exists = await prisma.faculty.findFirst({
        where: { OR: [{ code: f.code }, { name: f.name }] },
      });
      if (!exists) {
        await prisma.faculty.create({ data: f });
        count++;
      }
    }
    for (let i = 1; count < target; i++) {
      const code = `FAC-UBMA-${String(i).padStart(2, "0")}`;
      const name = `UBMA Academic Faculty ${i}`;
      const exists = await prisma.faculty.findFirst({
        where: { OR: [{ code }, { name }] },
      });
      if (!exists) {
        await prisma.faculty.create({
          data: { code, name, deanName: `Prof. Dean Representative ${i}` },
        });
        count++;
      }
    }
    console.log(`Faculty -> ${count}`);
  }

  // 1. Department (unique: name, code)
  {
    let count = await prisma.department.count();
    const target = targetFor(1);
    for (let i = 1; count < target; i++) {
      const code = `DEPT-${String(i).padStart(3, "0")}`;
      const name = `Department of Applied Sciences ${i}`;
      const exists = await prisma.department.findFirst({
        where: { OR: [{ code }, { name }] },
      });
      if (!exists) {
        await prisma.department.create({
          data: { name, code, facultyId: faculties[i % faculties.length] },
        });
        count++;
      }
    }
    console.log(`Department -> ${count}`);
  }

  // 2. Group (unique: name)
  {
    let count = await prisma.group.count();
    const target = targetFor(2);
    for (let i = 1; count < target; i++) {
      const spec = specialties[i % specialties.length];
      const year = (i % 3) + 1;
      const name = `${spec}-Y${year}-G${i + 10}`;
      const exists = await prisma.group.findUnique({ where: { name } });
      if (!exists) {
        await prisma.group.create({
          data: {
            name,
            year,
            specialty: spec,
            level: levels[i % levels.length],
            size: 22 + (i % 15),
          },
        });
        count++;
      }
    }
    console.log(`Group -> ${count}`);
  }
  const groups = await prisma.group.findMany({ orderBy: { id: "asc" } });

  // 3. Room (unique: code)
  {
    let count = await prisma.room.count();
    const target = targetFor(3);
    const roomTypes = ["AMPHI", "SMALL", "LAB"];
    for (let i = 1; count < target; i++) {
      const type = roomTypes[i % roomTypes.length];
      const prefix = type === "AMPHI" ? "Amphi" : type === "LAB" ? "Lab" : "Salle";
      const code = `${prefix} B-${String(i).padStart(2, "0")}`;
      const exists = await prisma.room.findUnique({ where: { code } });
      if (!exists) {
        await prisma.room.create({
          data: {
            code,
            type,
            capacity: type === "AMPHI" ? 180 : type === "LAB" ? 25 : 35,
            status: i % 12 === 0 ? "MAINTENANCE" : "AVAILABLE",
          },
        });
        count++;
      }
    }
    console.log(`Room -> ${count}`);
  }
  const rooms = await prisma.room.findMany({ orderBy: { id: "asc" } });

  // 4. Module (unique: name, code)
  {
    let count = await prisma.module.count();
    const target = targetFor(4);
    for (let i = 1; count < target; i++) {
      const spec = specialties[i % specialties.length];
      const year = (i % 3) + 1;
      const code = `MOD-${spec.slice(0, 3).toUpperCase()}-${String(i).padStart(3, "0")}`;
      const name = `${spec} Core Module ${i}`;
      const exists = await prisma.module.findFirst({
        where: { OR: [{ name }, { code }] },
      });
      if (!exists) {
        await prisma.module.create({
          data: {
            name,
            code,
            intitule: `${spec} Engineering Course ${i}`,
            departement: spec === "Math" ? "Mathematics" : "Computer Science",
            year,
            specialty: spec,
            level: levels[i % levels.length],
            absenceThreshold: 3,
            requiredCm: 1,
            requiredTd: 1,
            requiredTp: 1,
          },
        });
        count++;
      }
    }
    console.log(`Module -> ${count}`);
  }
  const modules = await prisma.module.findMany({ orderBy: { id: "asc" } });

  // 5. User (unique: email) — ensure >= 20 teachers so Wish (unique teacherId+rank) can reach 50+
  {
    let count = await prisma.user.count();
    let teacherCount = await prisma.user.count({ where: { role: "TEACHER" } });
    const target = 55;

    for (let i = 1; teacherCount < 22 && count < target; i++) {
      const email = `teacher.seed${i}@pui.edu`;
      const exists = await prisma.user.findUnique({ where: { email } });
      if (!exists) {
        await prisma.user.create({
          data: {
            name: `Prof. Faculty Member ${i}`,
            email,
            password: defaultHashedPw,
            role: "TEACHER",
            facultyId: faculties[i % faculties.length],
          },
        });
        teacherCount++;
        count++;
      }
    }

    for (let i = 1; count < target; i++) {
      const email = `student.seed${i}@pui.edu`;
      const exists = await prisma.user.findUnique({ where: { email } });
      if (!exists) {
        const grp = groups[i % groups.length];
        await prisma.user.create({
          data: {
            name: `Student Learner ${i}`,
            email,
            password: defaultHashedPw,
            role: "STUDENT",
            groupId: grp?.id || null,
            facultyId: faculties[i % faculties.length],
          },
        });
        count++;
      }
    }
    console.log(`User -> ${count} (teachers: ${teacherCount})`);
  }

  const [users, students, teachers, n1Users, n2Users] = await Promise.all([
    prisma.user.findMany({ orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { role: "STUDENT" }, include: { group: true }, orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { role: "TEACHER" }, orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { role: "N1" }, orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { role: { in: ["N2", "DEAN"] } }, orderBy: { id: "asc" } }),
  ]);

  const defaultTeacher = teachers[0] || users[0];
  const defaultN1 = n1Users[0] || users[0];
  const defaultN2 = n2Users[0] || defaultN1;

  // 6. Wish (unique: teacherId, rank)
  {
    let count = await prisma.wish.count();
    const target = targetFor(6);
    const existing = await prisma.wish.findMany({ select: { teacherId: true, rank: true } });
    const seen = new Set(existing.map((e) => `${e.teacherId}:${e.rank}`));
    for (const t of teachers) {
      for (const rank of [1, 2, 3]) {
        if (count >= target) break;
        const key = `${t.id}:${rank}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.wish.create({
          data: {
            teacherId: t.id,
            moduleId: modules[(t.id + rank) % modules.length].id,
            rank,
          },
        });
        count++;
      }
      if (count >= target) break;
    }
    console.log(`Wish -> ${count}`);
  }

  // 7. TeachingAssignment (unique: teacherId, moduleId, type)
  {
    let count = await prisma.teachingAssignment.count();
    const target = targetFor(7);
    const existing = await prisma.teachingAssignment.findMany({
      select: { teacherId: true, moduleId: true, type: true },
    });
    const seen = new Set(existing.map((e) => `${e.teacherId}:${e.moduleId}:${e.type}`));
    const types = ["CM", "TD", "TP"];
    for (let i = 0; i < modules.length && count < target; i++) {
      for (const type of types) {
        if (count >= target) break;
        const teacher = teachers[(i + types.indexOf(type)) % teachers.length];
        const key = `${teacher.id}:${modules[i].id}:${type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.teachingAssignment.create({
          data: { teacherId: teacher.id, moduleId: modules[i].id, type },
        });
        count++;
      }
    }
    console.log(`TeachingAssignment -> ${count}`);
  }

  // 8. GroupAssignment (unique: moduleId, type, groupId)
  {
    let count = await prisma.groupAssignment.count();
    const target = targetFor(8);
    const existing = await prisma.groupAssignment.findMany({
      select: { moduleId: true, type: true, groupId: true },
    });
    const seen = new Set(existing.map((e) => `${e.moduleId}:${e.type}:${e.groupId}`));
    const types = ["TD", "TP"];
    for (let i = 0; i < modules.length && count < target; i++) {
      for (const type of types) {
        if (count >= target) break;
        const grp = groups[i % groups.length];
        const teacher = teachers[i % teachers.length];
        const key = `${modules[i].id}:${type}:${grp.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.groupAssignment.create({
          data: { moduleId: modules[i].id, type, groupId: grp.id, teacherId: teacher.id },
        });
        count++;
      }
    }
    console.log(`GroupAssignment -> ${count}`);
  }

  // 9. RoomAttribution (unique: roomId, departmentId, semester)
  {
    let count = await prisma.roomAttribution.count();
    const target = targetFor(9);
    const existing = await prisma.roomAttribution.findMany({
      select: { roomId: true, departmentId: true, semester: true },
    });
    const seen = new Set(existing.map((e) => `${e.roomId}:${e.departmentId}:${e.semester}`));
    const deptNames = ["Computer Science", "Mathematics", "Physics", "Electronics", "Software Engineering"];
    for (let i = 0; i < rooms.length && count < target; i++) {
      for (const semester of ["S1", "S2"]) {
        if (count >= target) break;
        const dept = deptNames[i % deptNames.length];
        const key = `${rooms[i].id}:${dept}:${semester}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.roomAttribution.create({
          data: {
            roomId: rooms[i].id,
            departmentId: dept,
            semester,
            attributedById: defaultN2.id,
          },
        });
        count++;
      }
    }
    console.log(`RoomAttribution -> ${count}`);
  }

  // 10. Session (aligned to active TimetableConfig workingDays & timeSlots with varied heatmap density)
  {
    let count = await prisma.session.count();
    const target = 56;
    const statuses = ["PUBLISHED", "PUBLISHED", "PUBLISHED", "DRAFT", "TEACHER_ABSENT"];
    const types = ["CM", "TD", "TP"];
    const availRooms = rooms.filter((r) => r.status !== "MAINTENANCE");
    const roomPool = availRooms.length > 0 ? availRooms : rooms;

    // Distribute sessions unevenly across slots so the Room Occupancy Heatmap shows
    // realistic variation (peak slots, moderate slots, low slots, and quiet slots)
    const weightedSlots = [
      { dayIdx: 0, slotIdx: 0 },
      { dayIdx: 0, slotIdx: 0 },
      { dayIdx: 0, slotIdx: 1 },
      { dayIdx: 1, slotIdx: 0 },
      { dayIdx: 1, slotIdx: 1 },
      { dayIdx: 1, slotIdx: 1 },
      { dayIdx: 2, slotIdx: 0 },
      { dayIdx: 2, slotIdx: 2 },
      { dayIdx: 3, slotIdx: 1 },
      { dayIdx: 4, slotIdx: 0 },
    ];

    for (let i = count; i < target; i++) {
      const type = types[i % types.length];
      const mod = modules[i % modules.length];
      const teacher = teachers[i % teachers.length];
      const room = roomPool[i % roomPool.length];
      const grp = type === "CM" ? null : groups[i % groups.length];
      const pick = weightedSlots[i % weightedSlots.length];
      const day = days[pick.dayIdx % days.length];
      const time = timeSlots[pick.slotIdx % timeSlots.length];

      await prisma.session.create({
        data: {
          moduleId: mod.id,
          groupId: grp ? grp.id : null,
          teacherId: teacher.id,
          roomId: room.id,
          type,
          academicYear: activeCfg?.academicYear || "2025-2026",
          semester: activeCfg?.semester || "S1",
          day,
          time,
          mode: "NORMAL",
          status: statuses[i % statuses.length],
        },
      });
      count++;
    }
    console.log(`Session -> ${count}`);
  }
  const sessions = await prisma.session.findMany({ orderBy: { id: "asc" } });

  // 11. Attendance (unique: sessionId, studentId)
  {
    let count = await prisma.attendance.count();
    const target = targetFor(11);
    const existing = await prisma.attendance.findMany({
      select: { sessionId: true, studentId: true },
    });
    const seen = new Set(existing.map((e) => `${e.sessionId}:${e.studentId}`));
    for (const s of sessions) {
      for (const st of students) {
        if (count >= target) break;
        const key = `${s.id}:${st.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.attendance.create({
          data: {
            sessionId: s.id,
            studentId: st.id,
            status: count % 4 === 0 ? "ABSENT" : "PRESENT",
          },
        });
        count++;
      }
      if (count >= target) break;
    }
    console.log(`Attendance -> ${count}`);
  }

  // 12. AttendanceSession (unique: token)
  {
    let count = await prisma.attendanceSession.count();
    const target = targetFor(12);
    const now = Date.now();
    for (let i = count; i < target; i++) {
      await prisma.attendanceSession.create({
        data: {
          sessionId: sessions[i % sessions.length].id,
          token: `ATT-SEED-${now}-${i + 1}`,
          expiresAt: new Date(now + (i + 1) * 15 * 60 * 1000),
          status: i % 3 === 0 ? "OPEN" : "CLOSED",
        },
      });
      count++;
    }
    console.log(`AttendanceSession -> ${count}`);
  }
  const attendanceSessions = await prisma.attendanceSession.findMany({ orderBy: { id: "asc" } });

  // 13. AttendanceRecord (already >= 60, keep if >= 45)
  {
    let count = await prisma.attendanceRecord.count();
    const target = targetFor(13);
    if (count < target) {
      const existing = await prisma.attendanceRecord.findMany({
        select: { attendanceSessionId: true, studentId: true },
      });
      const seen = new Set(existing.map((e) => `${e.attendanceSessionId}:${e.studentId}`));
      for (const as of attendanceSessions) {
        for (const st of students) {
          if (count >= target) break;
          const key = `${as.id}:${st.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          await prisma.attendanceRecord.create({
            data: {
              attendanceSessionId: as.id,
              studentId: st.id,
              status: count % 3 === 0 ? "ABSENT" : "PRESENT",
              mode: "QR",
            },
          });
          count++;
        }
        if (count >= target) break;
      }
    }
    console.log(`AttendanceRecord -> ${count}`);
  }

  // 14. Justification (unique: attendanceRecordId)
  {
    let count = await prisma.justification.count();
    const target = targetFor(14);
    if (count < target) {
      const eligible = await prisma.attendanceRecord.findMany({
        where: { justification: null },
        orderBy: { id: "asc" },
        take: target - count,
      });
      const statuses = ["PENDING", "APPROVED", "REJECTED"];
      for (let i = 0; i < eligible.length; i++) {
        const status = statuses[i % statuses.length];
        await prisma.justification.create({
          data: {
            attendanceRecordId: eligible[i].id,
            fileUrl: `/uploads/justification_${eligible[i].id}.pdf`,
            fileName: `justification_${eligible[i].id}.pdf`,
            comment: `Official absence justification #${count + 1}`,
            status,
            decisionReason: status === "PENDING" ? null : "Reviewed by Department Head (N1)",
            decidedById: status === "PENDING" ? null : defaultN1.id,
          },
        });
        count++;
      }
    }
    console.log(`Justification -> ${count}`);
  }

  // 15. ExclusionRequest
  {
    let count = await prisma.exclusionRequest.count();
    const target = targetFor(15);
    const statuses = ["PENDING", "APPROVED", "REJECTED"];
    const reasons = [
      "Reached 6 unjustified absences in core module",
      "Exceeded maximum TD absence threshold",
      "Missed 6 consecutive TP sessions without justification",
      "Repeated unjustified absences across semester courses",
    ];
    for (let i = count; i < target; i++) {
      const status = statuses[i % statuses.length];
      await prisma.exclusionRequest.create({
        data: {
          studentId: students[i % students.length].id,
          status,
          reason: `${reasons[i % reasons.length]} (#${i + 1})`,
          decidedById: status === "PENDING" ? null : defaultN2.id,
        },
      });
      count++;
    }
    console.log(`ExclusionRequest -> ${count}`);
  }

  // 16. EmailOutbox (spread across recent days & departments for rich N3 analytics)
  {
    let count = await prisma.emailOutbox.count();
    const target = targetFor(16);
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const deptList = ["Computer Science", "Mathematics", "Physics", "Electronics", "Software Engineering"];
    for (let i = count; i < target; i++) {
      const st = students[i % students.length];
      const dept = deptList[i % deptList.length];
      const daysAgo = (i % 28) + 1;
      const isExclusion = i % 2 === 0;
      await prisma.emailOutbox.create({
        data: {
          to: isExclusion ? defaultN2.email : st.email,
          subject: isExclusion
            ? `Exclusion Request: ${st.name} (${dept})`
            : `Timetable Notification #${i + 1}: ${modules[i % modules.length].name}`,
          body: isExclusion
            ? `Department: ${dept}\nDepartment Head (N1) submitted an exclusion request for ${st.name} (${st.group?.name || dept}).`
            : `Automated schedule notification for ${st.name} regarding ${modules[i % modules.length].name}.`,
          sentAt: new Date(now - daysAgo * dayMs),
        },
      });
      count++;
    }
    console.log(`EmailOutbox -> ${count}`);
  }

  // 17. Notification
  {
    let count = await prisma.notification.count();
    const target = targetFor(17);
    for (let i = count; i < target; i++) {
      const u = users[i % users.length];
      await prisma.notification.create({
        data: {
          userId: u.id,
          title: `[SYSTEM] University Portal Update #${i + 1}`,
          message: `Automated portal notification #${i + 1} for ${u.name}.`,
          isRead: i % 3 === 0,
        },
      });
      count++;
    }
    console.log(`Notification -> ${count}`);
  }

  // 18. TimetableConfig (keep row 1 intact)
  {
    let count = await prisma.timetableConfig.count();
    const target = targetFor(18);
    const deptList = ["Computer Science", "Mathematics", "Physics", "Electronics", "Software Engineering"];
    for (let i = count; i < target; i++) {
      await prisma.timetableConfig.create({
        data: {
          department: `${deptList[i % deptList.length]} #${i + 1}`,
          academicYear: "2025-2026",
          semester: i % 2 === 0 ? "S1" : "S2",
          workingDays: days,
          startTime: "08:00",
          endTime: "17:00",
          sessionDuration: 90,
          breakDuration: 10,
          lunchDuration: 60,
          mode: i % 4 === 0 ? "RAMADAN" : "NORMAL",
        },
      });
      count++;
    }
    console.log(`TimetableConfig -> ${count}`);
  }

  // 19. CustomTimeSlot
  {
    let count = await prisma.customTimeSlot.count();
    const target = targetFor(19);
    const deptList = ["Computer Science", "Mathematics", "Physics", "Electronics", "Software Engineering"];
    const slotPairs = [
      ["08:30", "09:15"],
      ["09:20", "10:05"],
      ["10:15", "11:00"],
      ["11:05", "11:50"],
      ["13:00", "14:30"],
    ];
    for (let i = count; i < target; i++) {
      const [startTime, endTime] = slotPairs[i % slotPairs.length];
      await prisma.customTimeSlot.create({
        data: {
          departmentId: deptList[i % deptList.length],
          mode: i % 2 === 0 ? "RAMADAN" : "EXAM",
          startTime,
          endTime,
        },
      });
      count++;
    }
    console.log(`CustomTimeSlot -> ${count}`);
  }

  // 20. SystemSetting
  {
    let count = await prisma.systemSetting.count();
    const target = targetFor(20);
    for (let i = count; i < target; i++) {
      await prisma.systemSetting.create({
        data: {
          absenceLimit: 4 + (i % 4),
          justificationDays: 2 + (i % 4),
        },
      });
      count++;
    }
    console.log(`SystemSetting -> ${count}`);
  }

  // 21. Resource
  {
    let count = await prisma.resource.count();
    const target = targetFor(21);
    const resTypes = ["COURS", "TD", "TP"];
    for (let i = count; i < target; i++) {
      const mod = modules[i % modules.length];
      const rType = resTypes[i % resTypes.length];
      await prisma.resource.create({
        data: {
          moduleId: mod.id,
          title: `${mod.name} — ${rType} Material #${i + 1}`,
          type: rType,
          version: `1.${i % 5}`,
          isPublic: true,
          fileUrl: `/uploads/resource_${i + 1}.pdf`,
          fileName: `resource_${i + 1}.pdf`,
          mimeType: "application/pdf",
          fileSize: 150000 + i * 4096,
          uploadedById: teachers[i % teachers.length]?.id || defaultTeacher.id,
        },
      });
      count++;
    }
    console.log(`Resource -> ${count}`);
  }

  // 22. Utilisateur (unique: matricule, email)
  {
    let count = await prisma.utilisateur.count();
    const target = targetFor(22);
    const profils = ["A1", "A2", "N1", "N2", "N3"];
    for (let i = 1; count < target; i++) {
      const matricule = `MAT-2025-${String(i + 100).padStart(4, "0")}`;
      const email = `utilisateur.${i + 100}@pui.edu`;
      const exists = await prisma.utilisateur.findFirst({
        where: { OR: [{ matricule }, { email }] },
      });
      if (!exists) {
        const profil = profils[i % profils.length];
        await prisma.utilisateur.create({
          data: {
            matricule,
            nom: `Utilisateur Universitaire ${i}`,
            email,
            profil,
            groupeCode: profil === "A1" ? groups[i % groups.length]?.name || "CS-Y1-G1" : null,
          },
        });
        count++;
      }
    }
    console.log(`Utilisateur -> ${count}`);
  }
  const utilisateurs = await prisma.utilisateur.findMany({ orderBy: { creeLe: "asc" } });

  // 23. Salle (unique: code)
  {
    let count = await prisma.salle.count();
    const target = targetFor(23);
    const statuts = ["DISPONIBLE", "OCCUPEE", "MAINTENANCE", "BLOQUEE_R13"];
    for (let i = 1; count < target; i++) {
      const code = `SAL-SEED-${String(i).padStart(3, "0")}`;
      const exists = await prisma.salle.findUnique({ where: { code } });
      if (!exists) {
        await prisma.salle.create({
          data: {
            code,
            nom: `Salle Pédagogique ${i}`,
            capacite: 25 + (i % 6) * 15,
            statut: statuts[i % statuts.length],
          },
        });
        count++;
      }
    }
    console.log(`Salle -> ${count}`);
  }
  const salles = await prisma.salle.findMany();

  // 24. Seance
  {
    let count = await prisma.seance.count();
    const target = targetFor(24);
    const now = Date.now();
    for (let i = count; i < target; i++) {
      const debut = new Date(now + (i + 1) * 3600 * 1000);
      const fin = new Date(debut.getTime() + 90 * 60 * 1000);
      const mod = modules[i % modules.length];
      await prisma.seance.create({
        data: {
          titre: `Séance #${i + 1} — ${mod.name}`,
          groupeCode: groups[i % groups.length]?.name || "CS-Y1-G1",
          debut,
          fin,
          salleId: salles[i % salles.length].id,
          moduleId: mod.id,
        },
      });
      count++;
    }
    console.log(`Seance -> ${count}`);
  }
  const seances = await prisma.seance.findMany();

  // 25. SessionQR (unique: token)
  {
    let count = await prisma.sessionQR.count();
    const target = targetFor(25);
    const now = Date.now();
    for (let i = count; i < target; i++) {
      await prisma.sessionQR.create({
        data: {
          token: `SQR-SEED-${now}-${i + 1}`,
          seanceId: seances[i % seances.length].id,
          expireLe: new Date(now + (i + 1) * 20 * 60 * 1000),
          actif: i % 5 === 0,
        },
      });
      count++;
    }
    console.log(`SessionQR -> ${count}`);
  }

  // 26. Presence (unique: seanceId, utilisateurId)
  {
    let count = await prisma.presence.count();
    const target = targetFor(26);
    const existing = await prisma.presence.findMany({
      select: { seanceId: true, utilisateurId: true },
    });
    const seen = new Set(existing.map((e) => `${e.seanceId}:${e.utilisateurId}`));
    const statuts = ["EN_ATTENTE", "PRESENT", "RETARD", "ABSENT", "VALIDE", "REJETE"];
    for (const seance of seances) {
      for (const u of utilisateurs) {
        if (count >= target) break;
        const key = `${seance.id}:${u.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await prisma.presence.create({
          data: {
            seanceId: seance.id,
            utilisateurId: u.id,
            statut: statuts[count % statuts.length],
            commentaire: `Pointage automatique #${count + 1}`,
          },
        });
        count++;
      }
      if (count >= target) break;
    }
    console.log(`Presence -> ${count}`);
  }

  // 27. JournalAudit
  {
    let count = await prisma.journalAudit.count();
    const target = targetFor(27);
    const actions = ["CREATION_SEANCE", "GENERATION_QR", "VALIDATION_PRESENCE", "AFFECTATION_SALLE", "EXPORT_FEUILLE"];
    const entites = ["Seance", "SessionQR", "Presence", "Salle", "Utilisateur"];
    for (let i = count; i < target; i++) {
      await prisma.journalAudit.create({
        data: {
          acteurId: utilisateurs[i % utilisateurs.length]?.id || null,
          action: actions[i % actions.length],
          entite: entites[i % entites.length],
          entiteId: seances[i % seances.length]?.id || null,
          details: { seq: i + 1, source: "bulk-seed" },
        },
      });
      count++;
    }
    console.log(`JournalAudit -> ${count}`);
  }

  // 28. DemoClock (keep row 1 null/null intact)
  {
    let count = await prisma.demoClock.count();
    const target = targetFor(28);
    const times = ["08:15", "09:50", "11:30", "14:15", "15:55"];
    for (let i = count; i < target; i++) {
      await prisma.demoClock.create({
        data: {
          day: days[i % days.length],
          time: times[i % times.length],
        },
      });
      count++;
    }
    console.log(`DemoClock -> ${count}`);
  }

  // 29. UniversityCalendar
  {
    let count = await prisma.universityCalendar.count();
    const target = targetFor(29);
    for (let i = count; i < target; i++) {
      const startYear = 2000 + i;
      await prisma.universityCalendar.create({
        data: {
          academicYear: `${startYear}-${startYear + 1}`,
          s1Start: `${startYear}-09-15`,
          s1End: `${startYear + 1}-01-20`,
          s2Start: `${startYear + 1}-02-01`,
          s2End: `${startYear + 1}-06-15`,
          ramadanStart: `${startYear + 1}-02-18`,
          ramadanEnd: `${startYear + 1}-03-20`,
          holidays: [{ date: `${startYear}-11-01`, label: "Revolution Day" }],
        },
      });
      count++;
    }
    console.log(`UniversityCalendar -> ${count}`);
  }

  // 30. AttendanceImport & 31. AttendanceImportRow
  {
    let impCount = await prisma.attendanceImport.count();
    const impTarget = targetFor(30);
    for (let i = impCount; i < impTarget; i++) {
      const session = sessions[i % sessions.length];
      const imp = await prisma.attendanceImport.create({
        data: {
          sessionId: session.id,
          teacherId: session.teacherId || defaultTeacher.id,
          fileName: `attendance_batch_${i + 1}.csv`,
        },
      });
      const st = students[i % students.length];
      await prisma.attendanceImportRow.create({
        data: {
          importId: imp.id,
          studentIdentifier: `STU-${st.id}`,
          studentName: st.name,
          status: i % 4 === 0 ? "ABSENT" : "PRESENT",
          studentId: st.id,
        },
      });
      impCount++;
    }
    console.log(`AttendanceImport -> ${impCount}`);
  }

  {
    let rowCount = await prisma.attendanceImportRow.count();
    const rowTarget = targetFor(31);
    const imports = await prisma.attendanceImport.findMany({ orderBy: { id: "asc" } });
    for (let i = rowCount; i < rowTarget; i++) {
      const st = students[i % students.length];
      await prisma.attendanceImportRow.create({
        data: {
          importId: imports[i % imports.length].id,
          studentIdentifier: `STU-${st.id}`,
          studentName: st.name,
          status: i % 3 === 0 ? "ABSENT" : "PRESENT",
          studentId: st.id,
        },
      });
      rowCount++;
    }
    console.log(`AttendanceImportRow -> ${rowCount}`);
  }

  // 32. AuditLog
  {
    let count = await prisma.auditLog.count();
    const target = targetFor(32);
    const actions = ["SESSION_UPDATE", "SESSIONS_PUBLISH", "RATTRAPAGE_APPROVED", "EXCLUSION_REQUEST_CREATE", "TIMETABLE_CONFIG_UPDATE"];
    const roles = ["N1", "N2", "N3", "TEACHER"];
    for (let i = count; i < target; i++) {
      await prisma.auditLog.create({
        data: {
          actorId: users[i % users.length].id,
          actorRole: roles[i % roles.length],
          action: actions[i % actions.length],
          objectType: "Session",
          objectId: String(sessions[i % sessions.length].id),
          after: { status: "PUBLISHED", seq: i + 1 },
          reason: `Audit trail entry #${i + 1}`,
        },
      });
      count++;
    }
    console.log(`AuditLog -> ${count}`);
  }

  // 33. RattrapageRequest
  {
    let count = await prisma.rattrapageRequest.count();
    const target = targetFor(33);
    const statuses = ["PENDING", "APPROVED", "REJECTED"];
    for (let i = count; i < target; i++) {
      const status = statuses[i % statuses.length];
      const teacher = teachers[i % teachers.length];
      const mod = modules[i % modules.length];
      const room = rooms[i % rooms.length];
      const type = room.type === "AMPHI" ? "CM" : room.type === "LAB" ? "TP" : "TD";
      await prisma.rattrapageRequest.create({
        data: {
          teacherId: teacher.id,
          moduleId: mod.id,
          groupId: type === "CM" ? null : groups[i % groups.length].id,
          roomId: room.id,
          type,
          day: days[i % days.length],
          time: timeSlots[i % timeSlots.length],
          mode: "NORMAL",
          reason: `Rattrapage makeup request #${i + 1} for ${mod.name}`,
          status,
          decisionReason:
            status === "REJECTED"
              ? "Requested slot conflicts with faculty exam prep"
              : status === "APPROVED"
                ? "Approved and published by N1"
                : null,
          decidedById: status === "PENDING" ? null : defaultN1.id,
        },
      });
      count++;
    }
    console.log(`RattrapageRequest -> ${count}`);
  }

  console.log("All 33 tables filled!");
}

main()
  .catch((err) => {
    console.error("fill-all-tables error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
