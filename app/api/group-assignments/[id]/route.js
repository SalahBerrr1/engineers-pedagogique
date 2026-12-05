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
        { error: "Invalid group assignment ID." },
        { status: 400 }
      );
    }

    const existing = await prisma.groupAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Group assignment not found." },
        { status: 404 }
      );
    }

    await prisma.groupAssignment.delete({
      where: { id: assignmentId },
    });

    await writeAudit({
      actor,
      action: "GROUP_ASSIGNMENT_DELETE",
      objectType: "GroupAssignment",
      objectId: assignmentId,
      before: existing,
    });

    return NextResponse.json(
      { message: "Group assignment deleted." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/group-assignments/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete group assignment." },
      { status: 500 }
    );
  }
}
