import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const teachers = await prisma.user.findMany({
      where: { role: "TEACHER" },
      select: {
        id: true,
        name: true,
        email: true,
        wishes: {
          include: { module: true },
          orderBy: { rank: "asc" },
        },
      },
      orderBy: { name: "asc" },
    });

    const formatted = teachers.map((t) => {
      const byRank = new Map(t.wishes.map((w) => [w.rank, w.module?.name || null]));
      return {
        id: t.id,
        name: t.name,
        email: t.email,
        submitted: t.wishes.length > 0,
        choice1: byRank.get(1) || null,
        choice2: byRank.get(2) || null,
        choice3: byRank.get(3) || null,
      };
    });

    return NextResponse.json(formatted, { status: 200 });
  } catch (error) {
    console.error("GET /api/wishes/all error:", error);
    return NextResponse.json(
      { error: "Failed to load all teacher wishes." },
      { status: 500 }
    );
  }
}
