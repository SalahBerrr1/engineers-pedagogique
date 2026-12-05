import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER"]);
    if (response) return response;
    const rooms = await prisma.room.findMany({
      select: { id: true, code: true, type: true, capacity: true, status: true },
      orderBy: { code: "asc" },
    });
    return NextResponse.json(rooms, { status: 200 });
  } catch (error) {
    console.error("GET /api/rooms error:", error);
    return NextResponse.json(
      { error: "Failed to fetch rooms." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { response } = await requireRole(request, ["N2"]);
    if (response) return response;

    const body = await request.json();
    const code = String(body.code || "").trim();
    const capacity = Number(body.capacity);
    const type = String(body.type || "").trim().toUpperCase();

    if (!code) {
      return NextResponse.json(
        { error: "Room code is required." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(capacity) || capacity <= 0) {
      return NextResponse.json(
        { error: "Capacity must be a positive integer." },
        { status: 400 }
      );
    }

    if (!["AMPHI", "SMALL", "LAB"].includes(type)) {
      return NextResponse.json(
        { error: "Type must be AMPHI, SMALL, or LAB." },
        { status: 400 }
      );
    }

    const existing = await prisma.room.findUnique({ where: { code } });
    if (existing) {
      return NextResponse.json(
        { error: `Room "${code}" already exists.` },
        { status: 400 }
      );
    }

    const created = await prisma.room.create({
      data: {
        code,
        capacity,
        type,
        status: "AVAILABLE",
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/rooms error:", error);
    return NextResponse.json(
      { error: "Failed to create room." },
      { status: 500 }
    );
  }
}
