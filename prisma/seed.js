/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv/config");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding PUI Pédagogie database...");

  // 1. Groups (2 Groups: Group A and Group B)
  const groupA = await prisma.group.upsert({
    where: { name: "Group A" },
    update: {},
    create: {
      name: "Group A",
      specialty: "Computer Engineering",
      level: "L3",
    },
  });

  const groupB = await prisma.group.upsert({
    where: { name: "Group B" },
    update: {},
    create: {
      name: "Group B",
      specialty: "Data & AI Engineering",
      level: "L3",
    },
  });

  // 2. N1 (Department Head) & Teacher
  const n1User = await prisma.user.upsert({
    where: { email: "n1@pui.edu" },
    update: {},
    create: {
      name: "Dr. Karim Mansouri",
      email: "n1@pui.edu",
      password: "password123",
      role: "N1",
    },
  });

  const teacherUser = await prisma.user.upsert({
    where: { email: "teacher@pui.edu" },
    update: {},
    create: {
      name: "Prof. Nadia Benali",
      email: "teacher@pui.edu",
      password: "password123",
      role: "TEACHER",
    },
  });

  // 3. Students (5 per group = 10 total)
  const groupAStudents = [
    { name: "Amina El Fassi", email: "student@pui.edu" },
    { name: "Omar Benjelloun", email: "student.a2@pui.edu" },
    { name: "Lina Chraibi", email: "student.a3@pui.edu" },
    { name: "Mehdi Berrada", email: "student.a4@pui.edu" },
    { name: "Sara Ouazzani", email: "student.a5@pui.edu" },
  ];

  for (const s of groupAStudents) {
    await prisma.user.upsert({
      where: { email: s.email },
      update: { groupId: groupA.id },
      create: {
        name: s.name,
        email: s.email,
        password: "password123",
        role: "STUDENT",
        groupId: groupA.id,
      },
    });
  }

  const groupBStudents = [
    { name: "Yassine Tazi", email: "student.b1@pui.edu" },
    { name: "Salma Idrissi", email: "student.b2@pui.edu" },
    { name: "Hamza Alami", email: "student.b3@pui.edu" },
    { name: "Kenza Fassi", email: "student.b4@pui.edu" },
    { name: "Adam Zniber", email: "student.b5@pui.edu" },
  ];

  for (const s of groupBStudents) {
    await prisma.user.upsert({
      where: { email: s.email },
      update: { groupId: groupB.id },
      create: {
        name: s.name,
        email: s.email,
        password: "password123",
        role: "STUDENT",
        groupId: groupB.id,
      },
    });
  }

  // 4. Rooms (3 Rooms, Room A2 MUST be MAINTENANCE)
  const roomA1 = await prisma.room.upsert({
    where: { code: "A1" },
    update: { status: "AVAILABLE" },
    create: {
      code: "A1",
      capacity: 60,
      status: "AVAILABLE",
    },
  });

  const roomA2 = await prisma.room.upsert({
    where: { code: "A2" },
    update: { status: "MAINTENANCE" },
    create: {
      code: "A2",
      capacity: 40,
      status: "MAINTENANCE",
    },
  });

  const roomB1 = await prisma.room.upsert({
    where: { code: "B1" },
    update: { status: "AVAILABLE" },
    create: {
      code: "B1",
      capacity: 30,
      status: "AVAILABLE",
    },
  });

  // 5. Modules (3 Modules)
  const modDistributed = await prisma.module.upsert({
    where: { name: "Distributed Systems" },
    update: {},
    create: {
      name: "Distributed Systems",
      level: "L3",
      absenceThreshold: 3,
      code: "INF-301",
      intitule: "Distributed Systems",
      departement: "Computer Science",
    },
  });

  const modAlgebra = await prisma.module.upsert({
    where: { name: "Linear Algebra II" },
    update: {},
    create: {
      name: "Linear Algebra II",
      level: "L3",
      absenceThreshold: 4,
      code: "MAT-202",
      intitule: "Linear Algebra II",
      departement: "Mathematics",
    },
  });

  const modDatabase = await prisma.module.upsert({
    where: { name: "Database Engineering" },
    update: {},
    create: {
      name: "Database Engineering",
      level: "L3",
      absenceThreshold: 3,
      code: "INF-304",
      intitule: "Database Engineering",
      departement: "Computer Science",
    },
  });

  // 6. Sample Sessions & Resources (only if none exist yet)
  const existingSessions = await prisma.session.count();
  if (existingSessions === 0) {
    await prisma.session.createMany({
      data: [
        {
          moduleId: modDistributed.id,
          groupId: groupA.id,
          teacherId: teacherUser.id,
          roomId: roomA1.id,
          day: "Monday",
          time: "08:30 - 10:00",
          status: "PUBLISHED",
        },
        {
          moduleId: modAlgebra.id,
          groupId: groupB.id,
          teacherId: teacherUser.id,
          roomId: roomB1.id,
          day: "Tuesday",
          time: "10:15 - 11:45",
          status: "DRAFT",
        },
      ],
    });
  }

  const existingResources = await prisma.resource.count();
  if (existingResources === 0) {
    await prisma.resource.createMany({
      data: [
        {
          moduleId: modAlgebra.id,
          title: "Math_Course.pdf",
          fileUrl: "/resources/Math_Course.pdf",
          version: "1.0",
        },
        {
          moduleId: modDistributed.id,
          title: "Distributed_Systems_TD.pdf",
          fileUrl: "/resources/Distributed_Systems_TD.pdf",
          version: "1.2",
        },
        {
          moduleId: modDatabase.id,
          title: "Database_TP_Guide.pdf",
          fileUrl: "/resources/Database_TP_Guide.pdf",
          version: "1.0",
        },
      ],
    });
  }

  console.log("Seed completed:", {
    n1: n1User.email,
    teacher: teacherUser.email,
    groups: [groupA.name, groupB.name],
    rooms: [
      `${roomA1.code} (${roomA1.status})`,
      `${roomA2.code} (${roomA2.status})`,
      `${roomB1.code} (${roomB1.status})`,
    ],
    modules: [modDistributed.name, modAlgebra.name, modDatabase.name],
  });
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
