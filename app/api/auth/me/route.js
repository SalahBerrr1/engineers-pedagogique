import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET(request) {
  const actor = await getSession(request);
  if (!actor) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  return NextResponse.json({ user: actor }, { status: 200 });
}
