import { NextResponse } from "next/server";
import { applyJustificationDecision } from "@/lib/justification-decision";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    return await applyJustificationDecision({
      id,
      decision: body.decision ?? body.status,
      reason: body.reason ?? body.decisionReason,
    });
  } catch (error) {
    console.error("POST /api/justifications/[id]/decision error:", error);
    return NextResponse.json(
      { error: "Failed to submit justification decision." },
      { status: 500 }
    );
  }
}
