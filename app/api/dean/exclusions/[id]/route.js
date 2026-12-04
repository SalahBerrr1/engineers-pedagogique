import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/notifications";

function isDeanAuthorized(request) {
  const role = (request.headers.get("x-user-role") || "").toUpperCase();
  return role === "N2" || role === "DEAN";
}

export async function PATCH(request, { params }) {
  try {
    if (!isDeanAuthorized(request)) {
      return NextResponse.json(
        { error: "Access denied. Dean (N2) role required." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const exclusionId = Number(id);
    if (!Number.isInteger(exclusionId) || exclusionId <= 0) {
      return NextResponse.json(
        { error: "Invalid exclusion request ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const status = String(body.status || "").trim().toUpperCase();
    if (!["APPROVED", "REJECTED"].includes(status)) {
      return NextResponse.json(
        { error: "Status must be APPROVED or REJECTED." },
        { status: 400 }
      );
    }

    const existing = await prisma.exclusionRequest.findUnique({
      where: { id: exclusionId },
      include: {
        student: {
          include: { group: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Exclusion request not found." },
        { status: 404 }
      );
    }

    const [deanUser, n1User] = await Promise.all([
      prisma.user.findFirst({
        where: { role: { in: ["N2", "DEAN"] } },
        select: { id: true },
        orderBy: { id: "asc" },
      }),
      prisma.user.findFirst({
        where: { role: "N1" },
        select: { email: true },
        orderBy: { id: "asc" },
      }),
    ]);

    const updated = await prisma.exclusionRequest.update({
      where: { id: exclusionId },
      data: {
        status,
        decidedById: deanUser?.id || null,
      },
    });

    const studentName = existing.student?.name || "Student";
    const studentEmail = existing.student?.email;
    const n1Email = n1User?.email || "n1@pui.edu";

    if (studentEmail) {
      await sendNotification(
        `DEAN_EXCLUSION_${status}`,
        studentEmail,
        status === "APPROVED"
          ? "OFFICIAL: Academic Exclusion Approved by Dean (N2)"
          : "Dean Decision: Exclusion Request Rejected",
        status === "APPROVED"
          ? `Your academic exclusion has been approved by the Dean (N2). Reason: ${existing.reason}`
          : `The Dean (N2) has rejected the exclusion request for your record. Please contact your Department Head.`
      );
    }

    await sendNotification(
      `DEAN_EXCLUSION_${status}`,
      n1Email,
      `Exclusion Request ${status}: ${studentName}`,
      `The Dean (N2) has ${status} your exclusion request for ${studentName} (${existing.student?.group?.name || "Student"}).`
    );

    return NextResponse.json(
      { success: true, exclusion: updated },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/dean/exclusions/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update exclusion request." },
      { status: 500 }
    );
  }
}
