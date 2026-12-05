import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchProgres, ProgresUnavailableError } from "@/lib/progres";

/**
 * Strictly read-only proxy to PROGRES grades.
 * NEVER writes grades to the database.
 */
export async function GET(request, context) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    const actorEmail = (request.headers.get("x-user-email") || "")
      .trim()
      .toLowerCase();

    if (role !== "N1" && role !== "STUDENT" && role !== "A1") {
      return NextResponse.json(
        { error: "Access denied. Only N1 or the student can view grades." },
        { status: 403 }
      );
    }

    const params = await context.params;
    const rawStudentParam = String(params?.studentId || "").trim();
    if (!rawStudentParam) {
      return NextResponse.json(
        { error: "studentId parameter is required." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const semester = (searchParams.get("semester") || "S1").trim();

    // Resolve target student (accepts either PROGRES matricule e.g. 2024360101 or local User.id)
    let progresStudentId = rawStudentParam;
    let targetUser = null;

    const utilByMatricule = await prisma.utilisateur.findUnique({
      where: { matricule: rawStudentParam },
    });

    if (utilByMatricule) {
      progresStudentId = utilByMatricule.matricule;
      targetUser = await prisma.user.findUnique({
        where: { email: utilByMatricule.email },
        select: { id: true, email: true, facultyId: true, role: true },
      });
    } else if (/^\d+$/.test(rawStudentParam)) {
      const numericId = Number(rawStudentParam);
      if (Number.isSafeInteger(numericId) && numericId < 1000000) {
        targetUser = await prisma.user.findUnique({
          where: { id: numericId },
          select: { id: true, email: true, facultyId: true, role: true },
        });
        if (targetUser) {
          const utilByEmail = await prisma.utilisateur.findUnique({
            where: { email: targetUser.email },
          });
          if (utilByEmail?.matricule) {
            progresStudentId = utilByEmail.matricule;
          }
        }
      }
    }

    // RBAC checks
    if (role === "STUDENT" || role === "A1") {
      if (!actorEmail || !targetUser || targetUser.email.toLowerCase() !== actorEmail) {
        return NextResponse.json(
          { error: "Access denied. Students can only view their own grades." },
          { status: 403 }
        );
      }
    } else if (role === "N1") {
      const n1User = actorEmail
        ? await prisma.user.findUnique({
            where: { email: actorEmail },
            select: { id: true, role: true, facultyId: true },
          })
        : await prisma.user.findFirst({
            where: { role: "N1" },
            select: { id: true, role: true, facultyId: true },
          });

      if (!n1User || n1User.role !== "N1") {
        return NextResponse.json(
          { error: "Access denied. Valid N1 identity required." },
          { status: 403 }
        );
      }

      if (
        targetUser &&
        targetUser.facultyId &&
        n1User.facultyId &&
        targetUser.facultyId !== n1User.facultyId
      ) {
        return NextResponse.json(
          { error: "Access denied. Student belongs to another department." },
          { status: 403 }
        );
      }
    }

    // Read-through proxy to PROGRES mock
    const query = semester ? `?semester=${encodeURIComponent(semester)}` : "";
    let progresRes;
    try {
      progresRes = await fetchProgres(
        `/api/progres/notes/${encodeURIComponent(progresStudentId)}${query}`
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

    if (progresRes.status === 404) {
      return NextResponse.json(
        { error: "Student not found in PROGRES.", studentId: progresStudentId },
        { status: 404 }
      );
    }

    if (!progresRes.ok) {
      return NextResponse.json(
        { error: "PROGRES_UNAVAILABLE" },
        { status: 502 }
      );
    }

    return NextResponse.json(progresRes.data, { status: 200 });
  } catch (error) {
    console.error("GET /api/progres/grades/[studentId] error:", error);
    return NextResponse.json(
      { error: "Failed to load grades from PROGRES." },
      { status: 500 }
    );
  }
}
