import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH() {
  try {
    const result = await prisma.session.updateMany({
      where: { status: "DRAFT" },
      data: { status: "PUBLISHED" },
    });

    return NextResponse.json(
      {
        message: `Published ${result.count} draft session(s) successfully.`,
        count: result.count,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/sessions/publish error:", error);
    return NextResponse.json(
      { error: "Failed to publish draft sessions." },
      { status: 500 }
    );
  }
}
