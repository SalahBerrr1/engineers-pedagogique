import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export async function DELETE(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { id } = await params;
    const assignmentId = Number(id);

    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return NextResponse.json(
        { error: "Invalid teaching assignment ID." },
        { status: 400 }
      );
    }

    const existing = await prisma.teachingAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Teaching assignment not found." },
        { status: 404 }
      );
    }

    await prisma.teachingAssignment.delete({
      where: { id: assignmentId },
    });

    await writeAudit({
      actor,
      action: "TEACHING_ASSIGNMENT_DELETE",
      objectType: "TeachingAssignment",
      objectId: assignmentId,
      before: existing,
    });

    return NextResponse.json(
      { message: "Teaching assignment deleted." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/teaching-assignments/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete teaching assignment." },
      { status: 500 }
    );
  }
}
