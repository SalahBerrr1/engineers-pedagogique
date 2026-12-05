import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER"]);
    if (response) return response;
    const teachers = await prisma.user.findMany({
      where: { role: "TEACHER" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(teachers, { status: 200 });
  } catch (error) {
    console.error("GET /api/teachers error:", error);
    return NextResponse.json(
      { error: "Failed to fetch teachers." },
      { status: 500 }
    );
  }
}
