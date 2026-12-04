import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const FACULTY_LABELS = {
  "FAC-ENG": "Faculty of Engineering & Computer Science",
  "FAC-SCI": "Faculty of Exact Sciences",
  "FAC-ECO": "Faculty of Economics & Management",
};

function isRectorate(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "N3" || role === "RECTORATE";
}

export async function GET(request) {
  try {
    if (!isRectorate(request)) {
      return NextResponse.json(
        { error: "Access denied. Rectorate (N3) role required." },
        { status: 403 }
      );
    }

    const exclusions = await prisma.exclusionRequest.findMany({
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            facultyId: true,
            group: { select: { name: true, specialty: true } },
          },
        },
        decidedBy: {
          select: { id: true, name: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = exclusions.map((item) => {
      const facId = item.student?.facultyId || "FAC-ENG";
      return {
        id: item.id,
        studentName: item.student?.name || "Unknown Student",
        studentEmail: item.student?.email || "",
        faculty: FACULTY_LABELS[facId] || facId,
        department: item.student?.group?.specialty || "Computer Science",
        groupName: item.student?.group?.name || "Unassigned",
        reason: item.reason,
        status: item.status,
        decidedByName: item.decidedBy?.name || null,
        createdAt: item.createdAt,
      };
    });

    return NextResponse.json(formatted, { status: 200 });
  } catch (error) {
    console.error("GET /api/rectorate/exclusions error:", error);
    return NextResponse.json(
      { error: "Failed to load global exclusions audit." },
      { status: 500 }
    );
  }
}
