import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER"]);
    if (response) return response;
    const groups = await prisma.group.findMany({
      select: { id: true, name: true, year: true, specialty: true, size: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(groups, { status: 200 });
  } catch (error) {
    console.error("GET /api/groups error:", error);
    return NextResponse.json(
      { error: "Failed to fetch groups." },
      { status: 500 }
    );
  }
}
