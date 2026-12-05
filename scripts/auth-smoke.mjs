/**
 * Auth & RBAC smoke test suite (Node 22 global fetch).
 * Run from host against http://localhost:3000:
 *   node scripts/auth-smoke.mjs
 */

const BASE_URL = process.env.SMOKE_BASE_URL || "http://localhost:3000";
const DEMO_PASSWORD = process.env.SMOKE_PASSWORD || "password123";

let passed = 0;
let failed = 0;

function assert(condition, label, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${label}${detail ? ` -> ${detail}` : ""}`);
  }
}

async function login(email, password = DEMO_PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get("set-cookie") || "";
  const match = /pui_session=([^;]+)/.exec(setCookie);
  const cookie = match ? `pui_session=${match[1]}` : "";
  const data = await res.json().catch(() => ({}));
  return { status: res.status, cookie, user: data.user || null, data };
}

async function req(path, { method = "GET", cookie = "", headers = {}, body } = {}) {
  const h = { ...headers };
  if (cookie) h.Cookie = cookie;
  if (body !== undefined && !h["Content-Type"]) {
    h["Content-Type"] = "application/json";
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

async function main() {
  console.log(`Running auth smoke tests against ${BASE_URL}\n`);

  // 1. No cookie -> 401 on guarded routes
  for (const [method, path] of [
    ["GET", "/api/auth/me"],
    ["GET", "/api/sessions"],
    ["GET", "/api/absences/student"],
    ["GET", "/api/n1/student-absences"],
    ["GET", "/api/n2/stats"],
    ["GET", "/api/n3/stats"],
    ["GET", "/api/audit"],
    ["GET", "/api/emails"],
    ["GET", "/api/justifications"],
  ]) {
    const r = await req(path, { method });
    assert(r.status === 401, `No cookie -> 401 on ${method} ${path}`, `got ${r.status}`);
  }

  // 2. Demo logins
  const student = await login("student@pui.edu");
  assert(student.status === 200 && student.cookie && student.user?.role === "STUDENT", "Login student@pui.edu");

  const teacher1 = await login("teacher@pui.edu");
  assert(teacher1.status === 200 && teacher1.cookie && teacher1.user?.role === "TEACHER", "Login teacher@pui.edu");

  const teacher2 = await login("teacher2@pui.edu");
  assert(teacher2.status === 200 && teacher2.cookie && teacher2.user?.role === "TEACHER", "Login teacher2@pui.edu");

  const n1 = await login("n1@pui.edu");
  assert(n1.status === 200 && n1.cookie && n1.user?.role === "N1", "Login n1@pui.edu");

  const n2 = await login("dean@pui.edu");
  assert(n2.status === 200 && n2.cookie && n2.user?.role === "N2", "Login dean@pui.edu");

  const n3 = await login("n3@pui.edu");
  assert(n3.status === 200 && n3.cookie && n3.user?.role === "N3", "Login n3@pui.edu");

  // Wrong password -> 401
  const badLogin = await login("student@pui.edu", "wrong-password");
  assert(badLogin.status === 401, "Wrong password -> 401", `got ${badLogin.status}`);

  // 3. Student cookie on N1/N2/N3 routes -> 403
  for (const [method, path] of [
    ["GET", "/api/n1/student-absences"],
    ["PATCH", "/api/sessions/publish"],
    ["GET", "/api/n2/stats"],
    ["GET", "/api/n3/stats"],
    ["GET", "/api/audit"],
    ["GET", "/api/justifications"],
  ]) {
    const r = await req(path, { method, cookie: student.cookie });
    assert(r.status === 403, `Student cookie -> 403 on ${method} ${path}`, `got ${r.status}`);
  }

  // 4. Spoofing x-user-role: N1 with student cookie does NOTHING -> still 403
  const spoof1 = await req("/api/n1/student-absences", {
    cookie: student.cookie,
    headers: { "x-user-role": "N1", "x-user-email": "n1@pui.edu" },
  });
  assert(spoof1.status === 403, "Spoofing x-user-role: N1 with student cookie -> 403", `got ${spoof1.status}`);

  const spoof2 = await req("/api/sessions/publish", {
    method: "PATCH",
    cookie: student.cookie,
    headers: { "x-user-role": "N1", "x-user-email": "n1@pui.edu" },
  });
  assert(spoof2.status === 403, "Spoofing x-user-role: N1 on publish -> 403", `got ${spoof2.status}`);

  // 5. Tampered or expired cookie -> 401
  const tamperedCookie = student.cookie.slice(0, -4) + "AAAA";
  const rTampered = await req("/api/auth/me", { cookie: tamperedCookie });
  assert(rTampered.status === 401, "Tampered cookie -> 401", `got ${rTampered.status}`);

  const expiredPayload = Buffer.from(
    JSON.stringify({ uid: student.user?.id || 1, exp: 1000 })
  ).toString("base64url");
  const rExpired = await req("/api/auth/me", {
    cookie: `pui_session=${expiredPayload}.invalidsig`,
  });
  assert(rExpired.status === 401, "Expired/invalid cookie -> 401", `got ${rExpired.status}`);

  // 6. Student A cannot read Student B's absences or justifications
  const otherId = (student.user?.id || 1) + 999;
  const rOtherAbs = await req(`/api/absences/student?studentId=${otherId}`, {
    cookie: student.cookie,
  });
  assert(rOtherAbs.status === 403, "Student A reading Student B absences -> 403", `got ${rOtherAbs.status}`);

  const rOtherAlerts = await req(`/api/absences/alerts?studentId=${otherId}`, {
    cookie: student.cookie,
  });
  assert(rOtherAlerts.status === 403, "Student A reading Student B alerts -> 403", `got ${rOtherAlerts.status}`);

  // Check if any justification belongs to another student
  const n1Justifs = await req("/api/justifications", { cookie: n1.cookie });
  assert(n1Justifs.status === 200, "N1 can list justifications -> 200", `got ${n1Justifs.status}`);
  if (Array.isArray(n1Justifs.json)) {
    const otherJustif = n1Justifs.json.find(
      (j) => j.attendanceRecord?.student?.id && j.attendanceRecord.student.id !== student.user?.id
    );
    if (otherJustif) {
      const rOtherJustif = await req(`/api/justifications/${otherJustif.id}`, {
        cookie: student.cookie,
      });
      assert(rOtherJustif.status === 403, "Student A reading Student B justification -> 403", `got ${rOtherJustif.status}`);
    } else {
      console.log("INFO  No justification owned by another student to test cross-student download.");
    }
  }

  // 7. Teacher cannot close another teacher's session
  const t1Sessions = await req("/api/sessions", { cookie: teacher1.cookie });
  assert(t1Sessions.status === 200, "Teacher1 can list own sessions -> 200", `got ${t1Sessions.status}`);
  if (Array.isArray(t1Sessions.json) && t1Sessions.json.length > 0) {
    const t1SessionId = t1Sessions.json[0].id;
    const rCrossClose = await req("/api/attendance/close", {
      method: "PATCH",
      cookie: teacher2.cookie,
      body: { sessionId: t1SessionId },
    });
    assert(rCrossClose.status === 403, `Teacher2 closing Teacher1 session #${t1SessionId} -> 403`, `got ${rCrossClose.status}`);
  } else {
    console.log("INFO  Teacher1 has 0 sessions; skipping cross-teacher close check.");
  }

  // 8. N1/N2/N3 can read /api/audit
  for (const [label, acct] of [["N1", n1], ["N2", n2], ["N3", n3]]) {
    const rAud = await req("/api/audit", { cookie: acct.cookie });
    assert(rAud.status === 200, `${label} can read /api/audit -> 200`, `got ${rAud.status}`);
  }

  // 9. Key dashboards & services still work
  const rProgres = await req("/api/n1/progres/health", { cookie: n1.cookie });
  assert(rProgres.status === 200, "N1 PROGRES health -> 200", `got ${rProgres.status}`);

  const rResources = await req("/api/resources", { cookie: student.cookie });
  assert(rResources.status === 200, "Student resources -> 200", `got ${rResources.status}`);

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exit(1);
});
