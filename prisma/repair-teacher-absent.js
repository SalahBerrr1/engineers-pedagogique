/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv/config");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const absentSessions = await prisma.session.findMany({
    where: { status: "TEACHER_ABSENT" },
    include: {
      module: { select: { name: true } },
      teacher: { select: { name: true } },
    },
    orderBy: { id: "asc" },
  });

  if (absentSessions.length === 0) {
    console.log("No sessions with status TEACHER_ABSENT found.");
    return;
  }

  console.log(
    `Found ${absentSessions.length} session(s) marked TEACHER_ABSENT:`
  );
  for (const s of absentSessions) {
    console.log(
      `  - Session #${s.id}: ${s.module?.name || s.moduleId} | ${s.teacher?.name || s.teacherId} | ${s.day} ${s.time}`
    );
  }

  const result = await prisma.session.updateMany({
    where: { status: "TEACHER_ABSENT" },
    data: { status: "PUBLISHED" },
  });

  console.log(
    `Reset ${result.count} session(s) from TEACHER_ABSENT back to PUBLISHED.`
  );
}

main()
  .catch((err) => {
    console.error("Repair script error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
