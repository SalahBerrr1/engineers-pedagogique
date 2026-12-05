import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createSessionToken,
  getSessionCookieOptions,
  hashPassword,
  normalizeRole,
  verifyPassword,
} from "@/lib/auth";

const MAX_FAILURES_PER_MINUTE = 5;
const WINDOW_MS = 60 * 1000;
const failureBuckets = new Map();

function isRateLimited(email) {
  const now = Date.now();
  const timestamps = (failureBuckets.get(email) || []).filter(
    (ts) => now - ts < WINDOW_MS
  );
  failureBuckets.set(email, timestamps);
  return timestamps.length >= MAX_FAILURES_PER_MINUTE;
}

function recordFailure(email) {
  const now = Date.now();
  const timestamps = (failureBuckets.get(email) || []).filter(
    (ts) => now - ts < WINDOW_MS
  );
  timestamps.push(now);
  failureBuckets.set(email, timestamps);
}

function clearFailures(email) {
  failureBuckets.delete(email);
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    if (isRateLimited(email)) {
      return NextResponse.json(
        { error: "Too many failed login attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        password: true,
        role: true,
        groupId: true,
        facultyId: true,
        group: {
          select: { id: true, name: true, year: true, specialty: true, level: true },
        },
      },
    });

    if (!user) {
      recordFailure(email);
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    const { valid, needsRehash } = verifyPassword(password, user.password);
    if (!valid) {
      recordFailure(email);
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    clearFailures(email);

    if (needsRehash) {
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { password: hashPassword(password) },
        });
      } catch (rehashErr) {
        console.error("[Auth] Failed to rehash legacy password:", rehashErr?.message);
      }
    }

    const token = createSessionToken(user.id);
    const normalizedRole = normalizeRole(user.role);

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: normalizedRole,
          groupId: user.groupId,
          group: user.group || null,
          facultyId: user.facultyId || "FAC-ENG",
        },
      },
      { status: 200 }
    );

    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error?.message || "Error");
    return NextResponse.json(
      { error: "Authentication failed." },
      { status: 500 }
    );
  }
}
