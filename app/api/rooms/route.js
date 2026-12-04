import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const rooms = await prisma.room.findMany({
      where: {
        status: { not: "MAINTENANCE" },
      },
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
