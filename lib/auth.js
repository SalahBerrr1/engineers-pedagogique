import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "pui_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

const globalForAuth = globalThis;

function getSessionSecret() {
  const envSecret = (process.env.SESSION_SECRET || "").trim();
  if (envSecret.length >= 16) {
    return envSecret;
  }
  if (!globalForAuth.__puiEphemeralSessionSecret) {
    console.warn(
      "[Auth] SESSION_SECRET is missing or shorter than 16 chars; generating ephemeral per-process secret."
    );
    globalForAuth.__puiEphemeralSessionSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalForAuth.__puiEphemeralSessionSecret;
}

export function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(String(plainPassword), salt, 64)
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function isHashedPassword(stored) {
  return (
    typeof stored === "string" &&
    stored.startsWith("scrypt$") &&
    stored.split("$").length === 3
  );
}

/**
 * Verifies a password against a stored scrypt hash or legacy plain-text value.
 * Returns { valid: boolean, needsRehash: boolean }.
 */
export function verifyPassword(plainPassword, storedPassword) {
  if (typeof plainPassword !== "string" || typeof storedPassword !== "string") {
    return { valid: false, needsRehash: false };
  }

  if (isHashedPassword(storedPassword)) {
    const [, salt, hexHash] = storedPassword.split("$");
    if (!salt || !hexHash) return { valid: false, needsRehash: false };
    try {
      const expected = Buffer.from(hexHash, "hex");
      const actual = crypto.scryptSync(plainPassword, salt, expected.length);
      if (actual.length !== expected.length) {
        return { valid: false, needsRehash: false };
      }
      const valid = crypto.timingSafeEqual(actual, expected);
      return { valid, needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Legacy plain-text constant-time comparison
  const a = Buffer.from(plainPassword, "utf8");
  const b = Buffer.from(storedPassword, "utf8");
  const maxLen = Math.max(a.length, b.length, 1);
  const aPad = Buffer.alloc(maxLen);
  const bPad = Buffer.alloc(maxLen);
  a.copy(aPad);
  b.copy(bPad);
  const valid =
    a.length === b.length && crypto.timingSafeEqual(aPad, bPad);
  return { valid, needsRehash: valid };
}

function signPayload(payloadB64) {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createSessionToken(userId) {
  const payload = {
    uid: Number(userId),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    );
    if (
      !payload ||
      !Number.isInteger(payload.uid) ||
      payload.uid <= 0 ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }
    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge,
  };
}

function extractCookieFromRequest(request) {
  if (request?.cookies && typeof request.cookies.get === "function") {
    const val = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (val) return val;
  }
  const cookieHeader = request?.headers?.get?.("cookie") || "";
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function normalizeRole(rawRole) {
  const r = String(rawRole || "").trim().toUpperCase();
  if (r === "DEAN" || r === "N2") return "N2";
  if (r === "RECTORATE" || r === "N3") return "N3";
  if (r === "A1" || r === "STUDENT") return "STUDENT";
  if (r === "A2" || r === "TEACHER") return "TEACHER";
  if (r === "N1") return "N1";
  return r;
}

/**
 * Verifies the pui_session cookie and ALWAYS reloads the user from PostgreSQL.
 * Never trusts x-user-* headers or claims other than uid.
 */
export async function getSession(request) {
  let token = extractCookieFromRequest(request);
  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE_NAME)?.value || null;
    } catch {
      token = null;
    }
  }

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      groupId: true,
      facultyId: true,
      group: {
        select: { id: true, name: true, year: true, specialty: true, level: true },
      },
    },
  });

  if (!user) return null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role),
    rawRole: user.role,
    groupId: user.groupId,
    group: user.group || null,
    facultyId: user.facultyId || "FAC-ENG",
  };
}

/**
 * Guards an API route.
 * - If not authenticated -> returns { response: 401 { error: "UNAUTHENTICATED" } }
 * - If roles is provided and actor.role is not allowed -> returns { response: 403 { error: "FORBIDDEN" } }
 * - Otherwise returns { actor }
 */
export async function requireRole(request, allowedRoles = null) {
  const actor = await getSession(request);
  if (!actor) {
    return {
      actor: null,
      response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }),
    };
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const normalizedAllowed = new Set(allowedRoles.map(normalizeRole));
    if (!normalizedAllowed.has(actor.role)) {
      return {
        actor: null,
        response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }),
      };
    }
  }

  return { actor, response: null };
}
