/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv/config");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding PUI Pédagogie university data...");

  // 1. Groups across 2 Years (1, 2) and 2 Specialties (CS, Math)
  const csY1G1 = await prisma.group.upsert({
    where: { name: "CS-Y1-G1" },
    update: { year: 1, specialty: "CS", level: "Y1", size: 30 },
    create: { name: "CS-Y1-G1", year: 1, specialty: "CS", level: "Y1", size: 30 },
  });

  const csY1G2 = await prisma.group.upsert({
    where: { name: "CS-Y1-G2" },
    update: { year: 1, specialty: "CS", level: "Y1", size: 28 },
    create: { name: "CS-Y1-G2", year: 1, specialty: "CS", level: "Y1", size: 28 },
  });

  const csY2G1 = await prisma.group.upsert({
    where: { name: "CS-Y2-G1" },
    update: { year: 2, specialty: "CS", level: "Y2", size: 25 },
    create: { name: "CS-Y2-G1", year: 2, specialty: "CS", level: "Y2", size: 25 },
  });

  const mathY1G1 = await prisma.group.upsert({
    where: { name: "Math-Y1-G1" },
    update: { year: 1, specialty: "Math", level: "Y1", size: 25 },
    create: { name: "Math-Y1-G1", year: 1, specialty: "Math", level: "Y1", size: 25 },
  });

  // 2. Users (N1 + Dean N2 + Rectorate N3 + 2 Teachers + Students)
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

  await prisma.user.upsert({
    where: { email: "dean@pui.edu" },
    update: {},
    create: {
      name: "Dean of Faculty",
      email: "dean@pui.edu",
      password: "password123",
      role: "N2",
    },
  });

  await prisma.user.upsert({
    where: { email: "n3@pui.edu" },
    update: {},
    create: {
      name: "Rectorate Admin",
      email: "n3@pui.edu",
      password: "password123",
      role: "N3",
    },
  });

  const teacher1 = await prisma.user.upsert({
    where: { email: "teacher@pui.edu" },
    update: {},
    create: {
      name: "Prof. Nadia Benali",
      email: "teacher@pui.edu",
      password: "password123",
      role: "TEACHER",
    },
  });

  const teacher2 = await prisma.user.upsert({
    where: { email: "teacher2@pui.edu" },
    update: {},
    create: {
      name: "Dr. Amine Alami",
      email: "teacher2@pui.edu",
      password: "password123",
      role: "TEACHER",
    },
  });

  await prisma.user.upsert({
    where: { email: "student@pui.edu" },
    update: { groupId: csY1G1.id },
    create: {
      name: "Amina El Fassi",
      email: "student@pui.edu",
      password: "password123",
      role: "STUDENT",
      groupId: csY1G1.id,
    },
  });

  // 3. Rooms: Amphi A (AMPHI, 200), Salle 1 (SMALL, 30), Lab 1 (LAB, 25)
  const amphiA = await prisma.room.upsert({
    where: { code: "Amphi A" },
    update: { capacity: 200, type: "AMPHI", status: "AVAILABLE" },
    create: { code: "Amphi A", capacity: 200, type: "AMPHI", status: "AVAILABLE" },
  });

  const salle1 = await prisma.room.upsert({
    where: { code: "Salle 1" },
    update: { capacity: 30, type: "SMALL", status: "AVAILABLE" },
    create: { code: "Salle 1", capacity: 30, type: "SMALL", status: "AVAILABLE" },
  });

  const lab1 = await prisma.room.upsert({
    where: { code: "Lab 1" },
    update: { capacity: 25, type: "LAB", status: "AVAILABLE" },
    create: { code: "Lab 1", capacity: 25, type: "LAB", status: "AVAILABLE" },
  });

  // 4. Modules across Years (1, 2) and Specialties (CS, Math)
  const modAlgo = await prisma.module.upsert({
    where: { name: "Algorithms & Data Structures" },
    update: { year: 1, specialty: "CS", level: "Y1" },
    create: {
      name: "Algorithms & Data Structures",
      year: 1,
      specialty: "CS",
      level: "Y1",
      absenceThreshold: 3,
    },
  });

  const modOS = await prisma.module.upsert({
    where: { name: "Operating Systems" },
    update: { year: 2, specialty: "CS", level: "Y2" },
    create: {
      name: "Operating Systems",
      year: 2,
      specialty: "CS",
      level: "Y2",
      absenceThreshold: 3,
    },
  });

  const modMath = await prisma.module.upsert({
    where: { name: "Linear Algebra I" },
    update: { year: 1, specialty: "Math", level: "Y1" },
    create: {
      name: "Linear Algebra I",
      year: 1,
      specialty: "Math",
      level: "Y1",
      absenceThreshold: 4,
    },
  });

  const modDistributed = await prisma.module.upsert({
    where: { name: "Distributed Systems" },
    update: { year: 1, specialty: "CS", level: "Y1" },
    create: {
      name: "Distributed Systems",
      year: 1,
      specialty: "CS",
      level: "Y1",
      absenceThreshold: 3,
    },
  });

  // 5. Teaching Assignments (CM) & Group Assignments (TD/TP)
  await prisma.teachingAssignment.upsert({
    where: {
      teacherId_moduleId_type: {
        teacherId: teacher1.id,
        moduleId: modAlgo.id,
        type: "CM",
      },
    },
    update: {},
    create: { teacherId: teacher1.id, moduleId: modAlgo.id, type: "CM" },
  });

  await prisma.teachingAssignment.upsert({
    where: {
      teacherId_moduleId_type: {
        teacherId: teacher2.id,
        moduleId: modOS.id,
        type: "CM",
      },
    },
    update: {},
    create: { teacherId: teacher2.id, moduleId: modOS.id, type: "CM" },
  });

  await prisma.teachingAssignment.upsert({
    where: {
      teacherId_moduleId_type: {
        teacherId: teacher1.id,
        moduleId: modMath.id,
        type: "CM",
      },
    },
    update: {},
    create: { teacherId: teacher1.id, moduleId: modMath.id, type: "CM" },
  });

  const groupAssignmentsData = [
    { moduleId: modAlgo.id, type: "TD", groupId: csY1G1.id, teacherId: teacher1.id },
    { moduleId: modAlgo.id, type: "TD", groupId: csY1G2.id, teacherId: teacher2.id },
    { moduleId: modAlgo.id, type: "TP", groupId: csY1G1.id, teacherId: teacher1.id },
    { moduleId: modAlgo.id, type: "TP", groupId: csY1G2.id, teacherId: teacher2.id },
    { moduleId: modOS.id, type: "TD", groupId: csY2G1.id, teacherId: teacher2.id },
    { moduleId: modMath.id, type: "TD", groupId: mathY1G1.id, teacherId: teacher1.id },
  ];

  for (const ga of groupAssignmentsData) {
    await prisma.groupAssignment.upsert({
      where: {
        moduleId_type_groupId: {
          moduleId: ga.moduleId,
          type: ga.type,
          groupId: ga.groupId,
        },
      },
      update: { teacherId: ga.teacherId },
      create: ga,
    });
  }

  // 6. Sample Pedagogical Resources for Distributed Systems
  const existingResources = await prisma.resource.count({
    where: { moduleId: modDistributed.id },
  });
  if (existingResources === 0) {
    const samplePdfBase64 = Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF\n"
    ).toString("base64");

    await prisma.resource.createMany({
      data: [
        {
          moduleId: modDistributed.id,
          title: "Distributed Systems Lecture Notes",
          type: "COURS",
          version: "1.0",
          fileUrl: "/uploads/distributed_systems_v1.pdf",
          fileName: "distributed_systems_v1.pdf",
          mimeType: "application/pdf",
          fileSize: 1024,
          fileData: samplePdfBase64,
          uploadedById: teacher1.id,
        },
        {
          moduleId: modDistributed.id,
          title: "Distributed Systems Lecture Notes",
          type: "COURS",
          version: "2.0",
          fileUrl: "/uploads/distributed_systems_v2.pdf",
          fileName: "distributed_systems_v2.pdf",
          mimeType: "application/pdf",
          fileSize: 2048,
          fileData: samplePdfBase64,
          uploadedById: teacher1.id,
        },
        {
          moduleId: modDistributed.id,
          title: "Raft Consensus TD Sheet",
          type: "TD",
          version: "1.0",
          fileUrl: "/uploads/raft_td_1.pdf",
          fileName: "raft_td_1.pdf",
          mimeType: "application/pdf",
          fileSize: 1536,
          fileData: samplePdfBase64,
          uploadedById: teacher2.id,
        },
      ],
    });
  }

  console.log("Seed completed:", {
    n1: n1User.email,
    teachers: [teacher1.email, teacher2.email],
    groups: [csY1G1.name, csY1G2.name, csY2G1.name, mathY1G1.name],
    rooms: [amphiA.code, salle1.code, lab1.code],
    modules: [modAlgo.name, modOS.name, modMath.name, modDistributed.name],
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
