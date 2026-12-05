import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim().toUpperCase();
    const where =
      statusParam && ["PENDING", "ACCEPTED", "REJECTED"].includes(statusParam)
        ? { status: statusParam }
        : undefined;

    const justifications = await prisma.justification.findMany({
      where,
      select: {
        id: true,
        attendanceRecordId: true,
        fileUrl: true,
        fileName: true,
        comment: true,
        status: true,
        decisionReason: true,
        createdAt: true,
        attendanceRecord: {
          select: {
            id: true,
            scannedAt: true,
            student: {
              select: { id: true, name: true, email: true },
            },
            attendanceSession: {
              select: {
                session: {
                  select: {
                    day: true,
                    time: true,
                    module: { select: { id: true, name: true } },
                    room: { select: { code: true } },
                    teacher: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json(justifications, { status: 200 });
  } catch (error) {
    console.error("GET /api/justifications error:", error);
    return NextResponse.json(
      { error: "Failed to fetch justifications." },
      { status: 500 }
    );
  }
}
