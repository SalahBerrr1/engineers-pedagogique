import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request);
    if (response) return response;

    const isAdmin = ["N1", "N2", "N3"].includes(actor.role);
    const emails = await prisma.emailOutbox.findMany({
      where: isAdmin ? undefined : { to: actor.email },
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
