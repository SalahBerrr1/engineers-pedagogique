import { NextResponse } from "next/server";
import { fetchProgres } from "@/lib/progres";

export async function GET(request) {
  try {
    const role = (request.headers.get("x-user-role") || "").toUpperCase();
    if (role !== "N1") {
      return NextResponse.json(
        { error: "Access denied. Department Head (N1) role required." },
        { status: 403 }
      );
    }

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
