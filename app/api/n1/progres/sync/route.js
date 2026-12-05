import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  fetchProgres,
  mapDepartmentToProgres,
  ProgresUnavailableError,
} from "@/lib/progres";

// Matches seeded demo student password in prisma/seed.js
const DEMO_STUDENT_PASSWORD = "password123";

function parseYearFromLevel(level) {
  const match = /(\d+)/.exec(String(level || ""));
  if (!match) return 1;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 1 && num <= 5 ? num : 1;
}

export async function POST(request) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    const emailHeader = (request.headers.get("x-user-email") || "")
      .trim()
      .toLowerCase();

    if (role !== "N1") {
      return NextResponse.json(
        {
          error:
            "Access denied. Only Department Head (N1) can sync PROGRES data.",
        },
        { status: 403 }
      );
    }

    const [n1User, config] = await Promise.all([
      emailHeader
        ? prisma.user.findUnique({
            where: { email: emailHeader },
            select: { id: true, role: true, facultyId: true },
          })
        : prisma.user.findFirst({
            where: { role: "N1" },
            select: { id: true, role: true, facultyId: true },
          }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
    ]);

    if (!n1User || n1User.role !== "N1") {
      return NextResponse.json(
        { error: "Access denied. Valid N1 Department Head identity required." },
        { status: 403 }
      );
    }

    const n1Department = config?.department || "Computer Science";
    const expectedProgresDept = mapDepartmentToProgres(n1Department);

    let requestedDept = null;
    try {
      const body = await request.json();
      if (
        body &&
        typeof body.department === "string" &&
        body.department.trim()
      ) {
        requestedDept = body.department.trim();
      }
    } catch {
      // Empty body is fine
    }

    if (
      requestedDept &&
      mapDepartmentToProgres(requestedDept).toLowerCase() !==
        expectedProgresDept.toLowerCase()
    ) {
      return NextResponse.json(
        {
          error: `Access denied. N1 can only sync their own department (${n1Department}).`,
        },
        { status: 403 }
      );
    }

    let progresResponse;
    try {
      progresResponse = await fetchProgres(
        `/api/progres/groupes-etudiants?department=${encodeURIComponent(expectedProgresDept)}`
      );
    } catch (err) {
      if (err instanceof ProgresUnavailableError) {
        return NextResponse.json(
          { error: "PROGRES_UNAVAILABLE", message: err.message },
          { status: 502 }
        );
      }
      throw err;
    }

    if (!progresResponse.ok || !Array.isArray(progresResponse.data?.students)) {
      return NextResponse.json(
        { error: "PROGRES_UNAVAILABLE" },
        { status: 502 }
      );
    }

    const remoteStudents = progresResponse.data.students;
    let created = 0;
    let updated = 0;
    let unchanged = 0;
    let rejected = 0;
    const students = [];

    for (const row of remoteStudents) {
      const studentId = String(row?.student_id || "").trim();
      const email = String(row?.email || "").trim().toLowerCase();
      const fullName = String(row?.full_name || "").trim();
      const specialty = String(row?.specialty || "Informatique").trim();
      const level = String(row?.level || "L1").trim();
      const groupCode = String(row?.group || "G1").trim();

      if (!studentId || !email || !fullName) {
        const reason = "Missing required student_id, email, or full_name.";
        rejected += 1;
        students.push({
          student_id: studentId || "UNKNOWN",
          full_name: fullName || "Unknown",
          email,
          group: `${level}-${groupCode}`,
          specialty,
          action: "rejected",
          reason,
        });
        continue;
      }

      const groupName = `${level}-${groupCode}`;
      const year = parseYearFromLevel(level);

      try {
        const outcome = await prisma.$transaction(async (tx) => {
          // Create missing group/specialty if absent
          const grp = await tx.group.upsert({
            where: { name: groupName },
            update: { specialty, level, year },
            create: {
              name: groupName,
              specialty,
              level,
              year,
              size: 30,
            },
          });

          const existingUtil = await tx.utilisateur.findFirst({
            where: {
              OR: [{ matricule: studentId }, { email }],
            },
          });

          const lookupEmail = existingUtil?.email
            ? existingUtil.email.toLowerCase()
            : email;

          const existingUser =
            (await tx.user.findUnique({ where: { email } })) ||
            (lookupEmail !== email
              ? await tx.user.findUnique({ where: { email: lookupEmail } })
              : null);

          let rowAction = "unchanged";
          let rowReason = "Already up to date in database";

          if (existingUser) {
            const needsUpdate =
              existingUser.name !== fullName ||
              existingUser.groupId !== grp.id;
            if (needsUpdate) {
              await tx.user.update({
                where: { id: existingUser.id },
                data: {
                  name: fullName,
                  groupId: grp.id,
                },
              });
              rowAction = "updated";
              rowReason = "Updated student name/group";
            }
          } else {
            await tx.user.create({
              data: {
                name: fullName,
                email,
                password: DEMO_STUDENT_PASSWORD,
                role: "STUDENT",
                groupId: grp.id,
                facultyId: n1User.facultyId || "FAC-ENG",
              },
            });
            rowAction = "created";
            rowReason = "Imported new student";
          }

          if (existingUtil) {
            if (
              existingUtil.nom !== fullName ||
              existingUtil.groupeCode !== grp.name ||
              existingUtil.matricule !== studentId
            ) {
              await tx.utilisateur.update({
                where: { id: existingUtil.id },
                data: {
                  matricule: studentId,
                  nom: fullName,
                  groupeCode: grp.name,
                },
              });
            }
          } else {
            await tx.utilisateur.create({
              data: {
                matricule: studentId,
                nom: fullName,
                email,
                profil: "A1",
                groupeCode: grp.name,
              },
            });
          }

          return { action: rowAction, reason: rowReason };
        });

        if (outcome.action === "created") created += 1;
        else if (outcome.action === "updated") updated += 1;
        else unchanged += 1;

        students.push({
          student_id: studentId,
          full_name: fullName,
          email,
          group: groupName,
          specialty,
          action: outcome.action,
          reason: outcome.reason,
        });
      } catch (rowErr) {
        const reason = rowErr?.message || "Failed to sync student row.";
        rejected += 1;
        students.push({
          student_id: studentId,
          full_name: fullName,
          email,
          group: groupName,
          specialty,
          action: "rejected",
          reason,
        });
      }
    }

    return NextResponse.json(
      {
        created,
        updated,
        unchanged,
        rejected,
        students,
        syncedAt: new Date().toISOString(),
        department: expectedProgresDept,
        demoPassword: DEMO_STUDENT_PASSWORD,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/n1/progres/sync error:", error);
    return NextResponse.json(
      { error: "Failed to synchronize PROGRES data." },
      { status: 500 }
    );
  }
}
