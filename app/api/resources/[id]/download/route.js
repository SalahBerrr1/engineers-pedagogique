import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const resourceId = Number(id);

    if (!Number.isInteger(resourceId) || resourceId <= 0) {
      return NextResponse.json(
        { error: "Invalid resource ID." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const role = (
      request.headers.get("x-user-role") ||
      searchParams.get("role") ||
      ""
    ).toUpperCase();
    const email = (
      request.headers.get("x-user-email") ||
      searchParams.get("email") ||
      ""
    )
      .trim()
      .toLowerCase();

    if (!["TEACHER", "N1", "STUDENT"].includes(role)) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in to download resources." },
        { status: 401 }
      );
    }

    const resource = await prisma.resource.findUnique({
      where: { id: resourceId },
    });

    if (!resource) {
      return NextResponse.json(
        { error: "Resource not found." },
        { status: 404 }
      );
    }

    if (role === "STUDENT") {
      if (!resource.isPublic) {
        return NextResponse.json(
          { error: "Forbidden: This resource is currently private." },
          { status: 403 }
        );
      }

      if (!email) {
        return NextResponse.json(
          { error: "Forbidden: Student identity required." },
          { status: 403 }
        );
      }

      const student = await prisma.user.findUnique({
        where: { email },
        select: { id: true, role: true, groupId: true },
      });

      if (!student || student.role !== "STUDENT") {
        return NextResponse.json(
          { error: "Forbidden: Invalid student account." },
          { status: 403 }
        );
      }

      const enrolled = await prisma.session.findFirst({
        where: {
          moduleId: resource.moduleId,
          status: { not: "CANCELLED" },
          OR: student.groupId
            ? [{ groupId: student.groupId }, { groupId: null }]
            : [{ groupId: null }],
        },
      });

      if (!enrolled) {
        return NextResponse.json(
          { error: "Forbidden: Your group is not enrolled in this module." },
          { status: 403 }
        );
      }
    }

    let fileBuffer = null;

    if (resource.fileUrl && resource.fileUrl.startsWith("/uploads/")) {
      const diskPath = path.join(
        process.cwd(),
        "public",
        resource.fileUrl.replace(/^\/+/, "")
      );
      try {
        fileBuffer = await fs.readFile(diskPath);
      } catch {
        fileBuffer = null;
      }
    }

    if (!fileBuffer && resource.fileData) {
      fileBuffer = Buffer.from(resource.fileData, "base64");
    }

    if (!fileBuffer) {
      return NextResponse.json(
        { error: "File content unavailable." },
        { status: 404 }
      );
    }

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": resource.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${resource.fileName || "resource"}"`,
        "Content-Length": String(fileBuffer.length),
      },
    });
  } catch (error) {
    console.error("GET /api/resources/[id]/download error:", error);
    return NextResponse.json(
      { error: "Failed to download resource." },
      { status: 500 }
    );
  }
}
