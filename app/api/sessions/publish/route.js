import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { notifySessionsPublished } from "@/lib/notifications";

export async function PATCH(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const draftSessions = await prisma.session.findMany({
      where: { status: "DRAFT" },
      include: {
        teacher: { select: { id: true, name: true, email: true } },
        module: { select: { id: true, name: true, year: true, specialty: true } },
        group: { select: { id: true, name: true } },
      },
    });

    const result = await prisma.session.updateMany({
      where: { status: "DRAFT" },
      data: { status: "PUBLISHED" },
    });

    await writeAudit({
      actor,
      action: "SESSIONS_PUBLISH",
      objectType: "Session",
      after: { publishedCount: result.count },
    });

    if (draftSessions.length > 0) {
      await notifySessionsPublished(draftSessions);
    }

    return NextResponse.json(
      {
        message: `Published ${result.count} draft session(s) successfully.`,
        count: result.count,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/sessions/publish error:", error);
    return NextResponse.json(
      { error: "Failed to publish draft sessions." },
      { status: 500 }
    );
  }
}
