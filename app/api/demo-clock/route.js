import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getDayIndex, getNowInAlgiers, toMinutes } from "@/lib/sessionTime";
import { getServerNowInAlgiers, isDemoClockEnabled } from "@/lib/demoClockServer";

export async function GET(request) {
  try {
    const { response } = await requireRole(request);
    if (response) return response;
    const enabled = isDemoClockEnabled();
    const record = enabled
      ? await prisma.demoClock.findFirst({ orderBy: { id: "asc" } })
      : null;
    const now = await getServerNowInAlgiers();

    return NextResponse.json(
      {
        enabled,
        day: record?.day || null,
        time: record?.time || null,
        now,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/demo-clock error:", error);
    return NextResponse.json(
      { error: "Failed to read demo clock." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { response } = await requireRole(request, ["N1", "N2", "N3", "TEACHER"]);
    if (response) return response;

    if (!isDemoClockEnabled()) {
      return NextResponse.json(
        { error: "Demo clock is disabled (set DEMO_CLOCK_ENABLED=true)." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const existing = await prisma.demoClock.findFirst({
      orderBy: { id: "asc" },
    });

    if (body.reset) {
      if (existing) {
        await prisma.demoClock.update({
          where: { id: existing.id },
          data: { day: null, time: null },
        });
      }
      globalThis.__PUI_DEMO_CLOCK = null;
      const now = getNowInAlgiers();
      return NextResponse.json(
        { success: true, day: null, time: null, now },
        { status: 200 }
      );
    }

    const day = String(body.day || "").trim();
    const time = String(body.time || "").trim();

    if (getDayIndex(day) === -1 || toMinutes(time) === null) {
      return NextResponse.json(
        { error: "Valid day (e.g., Sunday..Thursday) and time (HH:mm) are required." },
        { status: 400 }
      );
    }

    const saved = existing
      ? await prisma.demoClock.update({
          where: { id: existing.id },
          data: { day, time },
        })
      : await prisma.demoClock.create({
          data: { day, time },
        });

    globalThis.__PUI_DEMO_CLOCK = { day: saved.day, time: saved.time };
    const now = getNowInAlgiers({ day: saved.day, time: saved.time });

    return NextResponse.json(
      { success: true, day: saved.day, time: saved.time, now },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/demo-clock error:", error);
    return NextResponse.json(
      { error: "Failed to update demo clock." },
      { status: 500 }
    );
  }
}
