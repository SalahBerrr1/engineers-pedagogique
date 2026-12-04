import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(request) {
  try {
    const body = await request.json();
    const token = String(body.token || "").trim().toUpperCase();
    const email = String(body.email || request.headers.get("x-user-email") || "")
      .trim()
      .toLowerCase();

    if (!token) {
      return NextResponse.json(
        { error: "Missing QR token." },
        { status: 400 }
      );
    }

    const attendanceSession = await prisma.attendanceSession.findUnique({
      where: { token },
      include: {
        session: {
          include: { module: true, group: true },
        },
      },
    });

    if (!attendanceSession) {
      return NextResponse.json(
        { error: "QR Code Expired" },
        { status: 404 }
      );
    }

    if (
      attendanceSession.status !== "OPEN" ||
      new Date() > new Date(attendanceSession.expiresAt)
    ) {
      return NextResponse.json(
        { error: "QR Code Expired" },
        { status: 400 }
      );
    }

    if (!email) {
      return NextResponse.json(
        { error: "Please log in as a student before scanning." },
        { status: 401 }
      );
    }

    const student = await prisma.user.findUnique({
      where: { email },
    });

    if (!student || student.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Wrong Group" },
        { status: 403 }
      );
    }

    const sessionGroupId = attendanceSession.session.groupId;
    if (sessionGroupId && student.groupId !== sessionGroupId) {
      return NextResponse.json(
        { error: "Wrong Group" },
        { status: 403 }
      );
    }

    const existingRecord = await prisma.attendanceRecord.findUnique({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendanceSession.id,
          studentId: student.id,
        },
      },
    });

    if (existingRecord && existingRecord.status === "PRESENT") {
      return NextResponse.json(
        { error: "Already Scanned" },
        { status: 409 }
      );
    }

    await prisma.attendanceRecord.upsert({
      where: {
        attendanceSessionId_studentId: {
          attendanceSessionId: attendanceSession.id,
          studentId: student.id,
        },
      },
      update: {
        status: "PRESENT",
        mode: "QR",
        scannedAt: new Date(),
      },
      create: {
        attendanceSessionId: attendanceSession.id,
        studentId: student.id,
        status: "PRESENT",
        mode: "QR",
      },
    });

    return NextResponse.json(
      {
        message: "Attendance Recorded",
        moduleName: attendanceSession.session.module?.name || "Class Session",
        groupName: attendanceSession.session.group?.name || "Promotion",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/attendance/scan error:", error);
    return NextResponse.json(
      { error: "Failed to record attendance." },
      { status: 500 }
    );
  }
}
