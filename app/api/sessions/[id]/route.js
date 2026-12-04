import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const ALLOWED_STATUSES = new Set(["UNASSIGNED", "DRAFT", "PUBLISHED", "CANCELLED"]);

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const sessionId = Number(id);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Invalid session ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { status } = body;

    if (!status || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Invalid status. Expected UNASSIGNED, DRAFT, or PUBLISHED." },
        { status: 400 }
      );
    }

    const existing = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const updated = await prisma.session.update({
      where: { id: sessionId },
      data: { status },
      include: {
        module: true,
        group: true,
        teacher: true,
        room: true,
      },
    });

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/sessions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update session status." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request, { params }) {
  try {
    const { id } = await params;
    const sessionId = Number(id);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Invalid session ID." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    if (session.status === "PUBLISHED") {
      return NextResponse.json(
        { error: "Cannot delete a published session." },
        { status: 403 }
      );
    }

    await prisma.session.delete({
      where: { id: sessionId },
    });

    return NextResponse.json(
      { message: "Session deleted successfully." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/sessions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete session." },
      { status: 500 }
    );
  }
}
