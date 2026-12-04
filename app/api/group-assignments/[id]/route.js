import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request, { params }) {
  try {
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
