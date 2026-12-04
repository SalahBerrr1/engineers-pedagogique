import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(request, { params }) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "TEACHER") {
      return NextResponse.json(
        { error: "Forbidden: Only TEACHER accounts can edit resources." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const resourceId = Number(id);
    if (!Number.isInteger(resourceId) || resourceId <= 0) {
      return NextResponse.json(
        { error: "Invalid resource ID." },
        { status: 400 }
      );
    }

    const existing = await prisma.resource.findUnique({
      where: { id: resourceId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Resource not found." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const data = {};

    if (typeof body.title === "string" && body.title.trim()) {
      data.title = body.title.trim();
    }
    if (body.moduleId !== undefined) {
      const modId = Number(body.moduleId);
      if (!Number.isInteger(modId) || modId <= 0) {
        return NextResponse.json(
          { error: "Invalid moduleId." },
          { status: 400 }
        );
      }
      data.moduleId = modId;
    }
    if (typeof body.isPublic === "boolean") {
      data.isPublic = body.isPublic;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { error: "No valid fields provided to update." },
        { status: 400 }
      );
    }

    const updated = await prisma.resource.update({
      where: { id: resourceId },
      data,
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

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/resources/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update resource." },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "TEACHER") {
      return NextResponse.json(
        { error: "Forbidden: Only TEACHER accounts can delete resources." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const resourceId = Number(id);
    if (!Number.isInteger(resourceId) || resourceId <= 0) {
      return NextResponse.json(
        { error: "Invalid resource ID." },
        { status: 400 }
      );
    }

    const existing = await prisma.resource.findUnique({
      where: { id: resourceId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Resource not found." },
        { status: 404 }
      );
    }

    await prisma.resource.delete({
      where: { id: resourceId },
    });

    return NextResponse.json(
      { message: "Resource deleted successfully." },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/resources/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete resource." },
      { status: 500 }
    );
  }
}
