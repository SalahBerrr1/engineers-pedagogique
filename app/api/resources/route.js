import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function groupResourcesByModule(resources) {
  const map = new Map();
  for (const res of resources) {
    const modId = res.moduleId;
    if (!map.has(modId)) {
      map.set(modId, {
        moduleId: modId,
        moduleName: res.module?.name || `Module #${modId}`,
        year: res.module?.year,
        specialty: res.module?.specialty,
        resources: [],
      });
    }
    map.get(modId).resources.push(res);
  }
  return Array.from(map.values());
}

export async function GET(request) {
  try {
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
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    let whereClause = {};

    if (role === "STUDENT") {
      if (!email) {
        return NextResponse.json(
          { error: "Student email is required." },
          { status: 401 }
        );
      }

      const student = await prisma.user.findUnique({
        where: { email },
        select: { id: true, role: true, groupId: true },
      });

      if (!student || student.role !== "STUDENT") {
        return NextResponse.json(
          { error: "Student account not found." },
          { status: 403 }
        );
      }

      const sessionFilters = student.groupId
        ? [{ groupId: student.groupId }, { groupId: null }]
        : [{ groupId: null }];

      const enrolledSessions = await prisma.session.findMany({
        where: {
          OR: sessionFilters,
          status: { not: "CANCELLED" },
        },
        select: { moduleId: true },
        distinct: ["moduleId"],
      });

      const moduleIds = enrolledSessions.map((s) => s.moduleId);
      whereClause = { isPublic: true, moduleId: { in: moduleIds } };
    }

    const resources = await prisma.resource.findMany({
      where: whereClause,
      select: {
        id: true,
        moduleId: true,
        title: true,
        type: true,
        version: true,
        isPublic: true,
        fileUrl: true,
        fileName: true,
        mimeType: true,
        fileSize: true,
        uploadedById: true,
        createdAt: true,
        module: {
          select: { id: true, name: true, year: true, specialty: true },
        },
        uploadedBy: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: [{ moduleId: "asc" }, { id: "desc" }],
    });

    return NextResponse.json(
      {
        resources,
        groupedByModule: groupResourcesByModule(resources),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/resources error:", error);
    return NextResponse.json(
      { error: "Failed to fetch resources." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const role = (
      request.headers.get("x-user-role") ||
      String(formData.get("role") || "")
    ).toUpperCase();

    if (role !== "TEACHER") {
      return NextResponse.json(
        { error: "Forbidden: Only TEACHER accounts can upload resources." },
        { status: 403 }
      );
    }

    const email = (
      request.headers.get("x-user-email") ||
      String(formData.get("email") || "")
    )
      .trim()
      .toLowerCase();

    const moduleId = Number(formData.get("moduleId"));
    const title = String(formData.get("title") || "").trim();
    const type = String(formData.get("type") || "COURS").toUpperCase();
    const file = formData.get("file");

    if (!moduleId || !title || !file || typeof file === "string") {
      return NextResponse.json(
        { error: "Module, title, and file are required." },
        { status: 400 }
      );
    }

    const mod = await prisma.module.findUnique({ where: { id: moduleId } });
    if (!mod) {
      return NextResponse.json({ error: "Module not found." }, { status: 404 });
    }

    let uploader = email
      ? await prisma.user.findUnique({ where: { email } })
      : null;
    if (!uploader) {
      uploader = await prisma.user.findFirst({ where: { role: "TEACHER" } });
    }

    // Versioning: increment version if same moduleId & title already exist
    const existingVersions = await prisma.resource.findMany({
      where: {
        moduleId,
        title: { equals: title, mode: "insensitive" },
      },
      orderBy: { id: "desc" },
    });

    let nextVersion = "1.0";
    if (existingVersions.length > 0) {
      const latestNum = Math.max(
        ...existingVersions.map((r) => Number.parseFloat(r.version) || 1.0)
      );
      nextVersion = (Math.floor(latestNum) + 1).toFixed(1);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64Data = buffer.toString("base64");

    const originalName = file.name || "resource.pdf";
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storedFileName = `${Date.now()}_${safeName}`;
    const fileUrl = `/uploads/${storedFileName}`;

    // Attempt saving to public/uploads/ (Docker-safe: Base64 fallback in DB always saved)
    try {
      const uploadsDir = path.join(process.cwd(), "public", "uploads");
      await fs.mkdir(uploadsDir, { recursive: true });
      await fs.writeFile(path.join(uploadsDir, storedFileName), buffer);
    } catch (fsError) {
      console.warn(
        "Could not write to public/uploads (using DB Base64 fallback):",
        fsError.message
      );
    }

    const created = await prisma.resource.create({
      data: {
        moduleId,
        title,
        type,
        version: nextVersion,
        fileUrl,
        fileName: originalName,
        mimeType: file.type || "application/octet-stream",
        fileSize: buffer.length,
        fileData: base64Data,
        uploadedById: uploader?.id || null,
      },
      select: {
        id: true,
        moduleId: true,
        title: true,
        type: true,
        version: true,
        isPublic: true,
        fileUrl: true,
        fileName: true,
        mimeType: true,
        fileSize: true,
        createdAt: true,
        module: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/resources error:", error);
    return NextResponse.json(
      { error: "Failed to upload resource." },
      { status: 500 }
    );
  }
}
