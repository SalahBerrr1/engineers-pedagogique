import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const modules = await prisma.module.findMany({
      select: { id: true, name: true, year: true, specialty: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(modules, { status: 200 });
  } catch (error) {
    console.error("GET /api/modules error:", error);
    return NextResponse.json(
      { error: "Failed to fetch modules." },
      { status: 500 }
    );
  }
}
