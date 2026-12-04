import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function isDeanAuthorized(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "N2" || role === "DEAN";
}

export async function GET(request) {
  try {
    if (!isDeanAuthorized(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

    const pending = await prisma.exclusionRequest.findMany({
      where: { status: "PENDING" },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            group: { select: { name: true, specialty: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = pending.map((item) => ({
      id: item.id,
      studentId: item.studentId,
      studentName: item.student?.name || "Unknown Student",
      studentEmail: item.student?.email || "",
      groupName: item.student?.group?.name || "Unassigned",
      specialty: item.student?.group?.specialty || "General",
      reason: item.reason,
      status: item.status,
      createdAt: item.createdAt,
    }));

    return NextResponse.json(formatted, { status: 200 });
  } catch (error) {
    console.error("GET /api/dean/exclusions error:", error);
    return NextResponse.json(
      { error: "Failed to fetch pending exclusions." },
      { status: 500 }
    );
  }
}
