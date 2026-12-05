import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";

export async function PATCH(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N2"]);
    if (response) return response;

    const { id } = await params;
    const exclusionId = Number(id);

    if (!Number.isInteger(exclusionId) || exclusionId <= 0) {
      return NextResponse.json(
        { error: "Invalid exclusion request ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const status = String(body.status || "").toUpperCase();

    if (!["APPROVED", "REJECTED"].includes(status)) {
      return NextResponse.json(
        { error: "Status must be APPROVED or REJECTED." },
        { status: 400 }
      );
    }

    const existing = await prisma.exclusionRequest.findUnique({
      where: { id: exclusionId },
      include: { student: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Exclusion request not found." },
        { status: 404 }
      );
    }

    const updated = await prisma.exclusionRequest.update({
      where: { id: exclusionId },
      data: { status, decidedById: actor.id },
      include: {
        student: { select: { id: true, name: true, email: true } },
      },
    });

    await writeAudit({
      actor,
      action: `EXCLUSION_${status}`,
      objectType: "ExclusionRequest",
      objectId: updated.id,
      before: { status: existing.status },
      after: { status: updated.status, studentId: existing.studentId },
      reason: existing.reason,
    });

    if (existing.student?.email) {
      await sendNotification(
        `EXCLUSION_${status}`,
        existing.student.email,
        status === "APPROVED"
          ? "OFFICIAL: Academic Exclusion Approved by Rectorate"
          : "Rectorate Decision: Exclusion Request Rejected",
        status === "APPROVED"
          ? "Your exclusion has been officially approved by the Rectorate."
          : "The Rectorate has reviewed and rejected the exclusion request. Please contact your Department Head."
      );
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/exclusions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update exclusion request." },
      { status: 500 }
    );
  }
}
