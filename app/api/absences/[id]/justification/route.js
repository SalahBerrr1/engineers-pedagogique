import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { calculateDeadline } from "@/lib/justification";

export async function POST(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["STUDENT"]);
    if (response) return response;

    const { id } = await params;
    const attendanceRecordId = Number(id);

    if (!Number.isInteger(attendanceRecordId) || attendanceRecordId <= 0) {
      return NextResponse.json(
        { error: "Invalid absence record ID." },
        { status: 400 }
      );
    }

    const record = await prisma.attendanceRecord.findUnique({
      where: { id: attendanceRecordId },
      include: {
        justification: true,
        student: true,
        attendanceSession: {
          include: { session: { include: { module: true } } },
        },
      },
    });

    if (!record) {
      return NextResponse.json(
        { error: "Absence record not found." },
        { status: 404 }
      );
    }

    if (record.studentId !== actor.id) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    if (record.status !== "ABSENT") {
      return NextResponse.json(
        { error: "Only ABSENT records can be justified." },
        { status: 400 }
      );
    }

    const setting = await prisma.systemSetting.findFirst({ orderBy: { id: "asc" } });
    const workingDaysLimit = setting?.justificationDays ?? 3;
    const deadline = calculateDeadline(record.scannedAt, workingDaysLimit);

    if (new Date() > deadline) {
      return NextResponse.json(
        {
          error: `Deadline Passed: Justifications must be submitted within ${workingDaysLimit} working days (by ${deadline.toLocaleDateString()}).`,
        },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let comment = "";
    let fileUrl = "/uploads/justification_note.txt";
    let fileName = "justification_note.txt";
    let base64Data = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      comment = String(formData.get("comment") || "").trim();
      const file = formData.get("file");

      if (file && typeof file !== "string") {
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        base64Data = buffer.toString("base64");
        fileName = file.name || "justification.pdf";
        const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storedName = `justif_${Date.now()}_${safeName}`;
        fileUrl = `/uploads/${storedName}`;

        try {
          const uploadsDir = path.join(process.cwd(), "public", "uploads");
          await fs.mkdir(uploadsDir, { recursive: true });
          await fs.writeFile(path.join(uploadsDir, storedName), buffer);
        } catch (fsErr) {
          console.warn("Could not write justification to disk:", fsErr.message);
        }
      }
    } else {
      const body = await request.json();
      comment = String(body.comment || "").trim();
      if (body.fileUrl) fileUrl = String(body.fileUrl);
    }

    if (!comment && !base64Data) {
      return NextResponse.json(
        { error: "Please attach a justification file or provide a comment." },
        { status: 400 }
      );
    }

    const justification = await prisma.justification.upsert({
      where: { attendanceRecordId },
      update: {
        fileUrl,
        fileName,
        fileData: base64Data,
        comment,
        status: "PENDING",
        decisionReason: null,
      },
      create: {
        attendanceRecordId,
        fileUrl,
        fileName,
        fileData: base64Data,
        comment,
        status: "PENDING",
      },
    });

    return NextResponse.json(justification, { status: 201 });
  } catch (error) {
    console.error("POST /api/absences/[id]/justification error:", error);
    return NextResponse.json(
      { error: "Failed to submit justification." },
      { status: 500 }
    );
  }
}
