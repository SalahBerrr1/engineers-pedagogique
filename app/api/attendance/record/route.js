import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(request) {
  try {
    const body = await request.json();
    const studentId = Number(body.studentId);
    const sessionId = Number(body.sessionId);
    const status = String(body.status || "").toUpperCase();

    if (!studentId || !sessionId || !["PRESENT", "ABSENT"].includes(status)) {
      return NextResponse.json(
        { error: "Valid studentId, sessionId, and status (PRESENT or ABSENT) are required." },
        { status: 400 }
      );
    }

    let attendanceSession = await prisma.attendanceSession.findFirst({
      where: { sessionId, status: "OPEN" },
      orderBy: { id: "desc" },
    });

    if (!attendanceSession) {
      const token = crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
      attendanceSession = await prisma.attendanceSession.create({
        data: {
          sessionId,
          token,
          expiresAt: new Date(Date.now() + 120 * 1000),
          status: "OPEN",
        },
      });
    }

    const record = await prisma.attendanceRecord.upsert({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendanceSession.id,
          studentId,
        },
      },
      update: {
        status,
        mode: "MANUAL",
        scannedAt: new Date(),
      },
      create: {
        attendanceSessionId: attendanceSession.id,
        studentId,
        status,
        mode: "MANUAL",
      },
    });

    return NextResponse.json(record, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/attendance/record error:", error);
    return NextResponse.json(
      { error: "Failed to update attendance record." },
      { status: 500 }
    );
  }
}
