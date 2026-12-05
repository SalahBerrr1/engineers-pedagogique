import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { fetchProgres } from "@/lib/progres";

export async function GET(request) {
  try {
    const { response } = await requireRole(request, ["N1"]);
    if (response) return response;

    const res = await fetchProgres("/health");
    if (res.ok && res.data?.status === "ok") {
      return NextResponse.json(
        {
          online: true,
          service: res.data.service || "progres-mock",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { online: false, error: "PROGRES_UNAVAILABLE" },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { online: false, error: "PROGRES_UNAVAILABLE" },
      { status: 200 }
    );
  }
}
