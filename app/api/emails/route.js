import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const scope = String(searchParams.get("scope") || "").trim().toLowerCase();
    const actorEmail = String(actor.email || "").trim().toLowerCase();

    let where;

    if (
      scope === "mine" ||
      actor.role === "STUDENT" ||
      actor.role === "TEACHER"
    ) {
      // Strictly personal inbox for STUDENT and TEACHER (or when ?scope=mine)
      where = { to: { equals: actorEmail, mode: "insensitive" } };
    } else if (actor.role === "N1") {
      // Department Head (N1): sees own emails + department users (N1, TEACHER, STUDENT)
      const deptUsers = await prisma.user.findMany({
        where: { role: { in: ["N1", "TEACHER", "STUDENT"] } },
        select: { email: true },
      });
      const allowedEmails = Array.from(
        new Set([
          actorEmail,
          ...deptUsers.map((u) => String(u.email || "").trim().toLowerCase()),
        ])
      ).filter(Boolean);
      where = { to: { in: allowedEmails, mode: "insensitive" } };
    } else if (actor.role === "N2") {
      // Faculty Dean (N2): sees own emails + all users in their faculty (N2/DEAN, N1, TEACHER, STUDENT)
      const facultyUsers = await prisma.user.findMany({
        where: {
          facultyId: actor.facultyId,
          role: { in: ["N2", "DEAN", "N1", "TEACHER", "STUDENT"] },
        },
        select: { email: true },
      });
      const allowedEmails = Array.from(
        new Set([
          actorEmail,
          ...facultyUsers.map((u) => String(u.email || "").trim().toLowerCase()),
        ])
      ).filter(Boolean);
      where = { to: { in: allowedEmails, mode: "insensitive" } };
    } else if (actor.role === "N3") {
      // Rectorate (N3): global audit oversight across all outbox emails
      where = undefined;
    } else {
      where = { to: { equals: actorEmail, mode: "insensitive" } };
    }

    const emails = await prisma.emailOutbox.findMany({
      where,
      orderBy: { sentAt: "desc" },
    });

    return NextResponse.json(emails, { status: 200 });
  } catch (error) {
    console.error("GET /api/emails error:", error);
    return NextResponse.json(
      { error: "Failed to fetch email outbox." },
      { status: 500 }
    );
  }
}
