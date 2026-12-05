import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3"]);
    if (response) return response;
    const exclusions = await prisma.exclusionRequest.findMany({
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            group: { select: { name: true } },
          },
        },
        decidedBy: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(exclusions, { status: 200 });
  } catch (error) {
    console.error("GET /api/exclusions error:", error);
    return NextResponse.json(
      { error: "Failed to fetch exclusion requests." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const body = await request.json();
    const studentId = Number(body.studentId);
    const reason = String(body.reason || "").trim();

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return NextResponse.json(
        { error: "Valid studentId is required." },
        { status: 400 }
      );
    }

    if (!reason) {
      return NextResponse.json(
        { error: "A reason is required to demand exclusion." },
        { status: 400 }
      );
    }

    const student = await prisma.user.findUnique({
      where: { id: studentId },
      include: { group: true },
    });

    if (!student || student.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Student not found." },
        { status: 404 }
      );
    }

    const exclusion = await prisma.exclusionRequest.create({
      data: {
        studentId: student.id,
        reason,
        status: "PENDING",
      },
    });

    await writeAudit({
      actor,
      action: "EXCLUSION_REQUEST_CREATE",
      objectType: "ExclusionRequest",
      objectId: exclusion.id,
      after: { studentId: student.id, status: "PENDING" },
      reason,
    });

    const deanUser = await prisma.user.findFirst({
      where: { role: { in: ["N2", "DEAN"] } },
      select: { email: true },
      orderBy: { id: "asc" },
    });
    const deanEmail = deanUser?.email || "dean@pui.edu";

    await sendNotification(
      "EXCLUSION_REQUEST",
      deanEmail,
      `Exclusion Request: ${student.name}`,
      `Department Head (N1) has demanded academic exclusion for ${student.name} (${student.group?.name || "Student"}). Reason: ${reason}`
    );

    return NextResponse.json(
      {
        success: true,
        message: "Exclusion request sent to the Dean (N2).",
        exclusion,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/exclusions error:", error);
    return NextResponse.json(
      { error: "Failed to create exclusion request." },
      { status: 500 }
    );
  }
}
