import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/notifications";
import { writeAudit } from "@/lib/audit";

/**
 * Shared handler for accepting or rejecting an absence justification
 * and sending an EmailOutbox notification to the student.
 */
export async function applyJustificationDecision({ id, decision, reason, actor = null }) {
  const justificationId = Number(id);
  if (!Number.isInteger(justificationId) || justificationId <= 0) {
    return NextResponse.json(
      { error: "Invalid justification ID." },
      { status: 400 }
    );
  }

  const normalizedDecision = String(decision || "").trim().toUpperCase();
  const normalizedReason = String(reason || "").trim();

  if (!["ACCEPTED", "REJECTED"].includes(normalizedDecision)) {
    return NextResponse.json(
      { error: "Decision must be ACCEPTED or REJECTED." },
      { status: 400 }
    );
  }

  if (normalizedDecision === "REJECTED" && !normalizedReason) {
    return NextResponse.json(
      { error: "A rejection reason is required when rejecting a justification." },
      { status: 400 }
    );
  }

  const existing = await prisma.justification.findUnique({
    where: { id: justificationId },
    include: {
      attendanceRecord: {
        include: {
          student: true,
          attendanceSession: {
            include: { session: { include: { module: true } } },
          },
        },
      },
    },
  });

  if (!existing) {
    return NextResponse.json(
      { error: "Justification not found." },
      { status: 404 }
    );
  }

  const n1User = actor || (await prisma.user.findFirst({ where: { role: "N1" } }));

  const updated = await prisma.justification.update({
    where: { id: justificationId },
    data: {
      status: normalizedDecision,
      decisionReason: normalizedReason || null,
      decidedById: n1User?.id || null,
    },
  });

  await writeAudit({
    actor: n1User,
    actorRole: n1User?.role || "N1",
    action: `JUSTIFICATION_${normalizedDecision}`,
    objectType: "Justification",
    objectId: updated.id,
    before: { status: existing.status },
    after: { status: updated.status },
    reason: normalizedReason || null,
  });

  const student = existing.attendanceRecord?.student;
  const moduleName =
    existing.attendanceRecord?.attendanceSession?.session?.module?.name ||
    "Class Session";

  if (student?.email) {
    await sendNotification(
      `JUSTIFICATION_${normalizedDecision}`,
      student.email,
      `Absence Justification ${normalizedDecision}: ${moduleName}`,
      normalizedDecision === "ACCEPTED"
        ? `Good news! Your absence justification for ${moduleName} has been ACCEPTED by the Department Head.`
        : `Your absence justification for ${moduleName} has been REJECTED by the Department Head. Reason: ${normalizedReason}`
    );
  }

  return NextResponse.json(updated, { status: 200 });
}
