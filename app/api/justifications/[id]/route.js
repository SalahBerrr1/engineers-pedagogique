import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { applyJustificationDecision } from "@/lib/justification-decision";

function getMimeType(fileName) {
  const ext = path.extname(fileName || "").toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".txt") return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

export async function GET(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1", "STUDENT"]);
    if (response) return response;

    const { id } = await params;
    const justificationId = Number(id);
    if (!Number.isInteger(justificationId) || justificationId <= 0) {
      return NextResponse.json({ error: "Invalid ID." }, { status: 400 });
    }

    const justif = await prisma.justification.findUnique({
      where: { id: justificationId },
      include: { attendanceRecord: { select: { studentId: true } } },
    });
    if (!justif) {
      return NextResponse.json({ error: "Justification not found." }, { status: 404 });
    }

    if (
      actor.role === "STUDENT" &&
      justif.attendanceRecord?.studentId !== actor.id
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    let fileBuffer = null;
    if (justif.fileUrl && justif.fileUrl.startsWith("/uploads/")) {
      const diskPath = path.join(
        process.cwd(),
        "public",
        justif.fileUrl.replace(/^\/+/, "")
      );
      try {
        fileBuffer = await fs.readFile(diskPath);
      } catch {
        fileBuffer = null;
      }
    }

    if (!fileBuffer && justif.fileData) {
      fileBuffer = Buffer.from(justif.fileData, "base64");
    }

    if (!fileBuffer) {
      fileBuffer = Buffer.from(justif.comment || "Justification Note", "utf-8");
    }

    const fileName = justif.fileName || "justification.txt";
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": getMimeType(fileName),
        "Content-Disposition": `inline; filename="${fileName}"`,
      },
    });
  } catch (error) {
    console.error("GET /api/justifications/[id] error:", error);
    return NextResponse.json({ error: "Failed to download file." }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { id } = await params;
    const body = await request.json();
    return await applyJustificationDecision({
      id,
      decision: body.status ?? body.decision,
      reason: body.decisionReason ?? body.reason,
      actor,
    });
  } catch (error) {
    console.error("PATCH /api/justifications/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update justification." },
      { status: 500 }
    );
  }
}
