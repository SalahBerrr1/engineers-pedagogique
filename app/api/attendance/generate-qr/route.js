import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function generateShortToken() {
  return crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
}

export async function POST(request) {
  try {
    const body = await request.json();
    const sessionId = Number(body.sessionId);

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId is required." },
        { status: 400 }
      );
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { module: true, group: true },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const token = generateShortToken();
    const expiresAt = new Date(Date.now() + 20 * 1000);

    // Reuse existing OPEN AttendanceSession if present so scanned records persist across QR refreshes
    const existingOpen = await prisma.attendanceSession.findFirst({
      where: { sessionId, status: "OPEN" },
      orderBy: { id: "desc" },
    });

    const attendanceSession = existingOpen
      ? await prisma.attendanceSession.update({
          where: { id: existingOpen.id },
          data: { token, expiresAt },
        })
      : await prisma.attendanceSession.create({
          data: {
            sessionId,
            token,
            expiresAt,
            status: "OPEN",
          },
        });

    return NextResponse.json(
      {
        attendanceSessionId: attendanceSession.id,
        sessionId,
        token: attendanceSession.token,
        expiresAt: attendanceSession.expiresAt,
        status: attendanceSession.status,
        qrUrl: `http://localhost:3000/attend/${attendanceSession.token}`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/attendance/generate-qr error:", error);
    return NextResponse.json(
      { error: "Failed to generate attendance QR code." },
      { status: 500 }
    );
  }
}
