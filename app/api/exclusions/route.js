import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const exclusions = await prisma.exclusionRequest.findMany({
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            group: { select: { name: true } },
          },
        },
        decidedBy: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(exclusions, { status: 200 });
  } catch (error) {
    console.error("GET /api/exclusions error:", error);
    return NextResponse.json(
      { error: "Failed to fetch exclusion requests." },
      { status: 500 }
    );
  }
}
