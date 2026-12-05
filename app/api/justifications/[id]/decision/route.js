import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { applyJustificationDecision } from "@/lib/justification-decision";

export async function POST(request, { params }) {
  try {
    const { actor, response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const { id } = await params;
    const body = await request.json();
    return await applyJustificationDecision({
      id,
      decision: body.decision ?? body.status,
      reason: body.reason ?? body.decisionReason,
      actor,
    });
  } catch (error) {
    console.error("POST /api/justifications/[id]/decision error:", error);
    return NextResponse.json(
      { error: "Failed to submit justification decision." },
      { status: 500 }
    );
  }
}
