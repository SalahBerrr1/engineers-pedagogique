import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "N1") {
      return NextResponse.json(
        { error: "Only Department Head (N1) can view all teacher wishes." },
        { status: 403 }
      );
    }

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
