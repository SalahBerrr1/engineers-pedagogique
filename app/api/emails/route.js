import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const emails = await prisma.emailOutbox.findMany({
      orderBy: { sentAt: "desc" },
    });

    return NextResponse.json(emails, { status: 200 });
  } catch (error) {
    console.error("GET /api/emails error:", error);
    return NextResponse.json(
      { error: "Failed to fetch email outbox." },
      { status: 500 }
    );
  }
}
