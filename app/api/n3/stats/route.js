import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function isRectorate(request) {
  const role = (request.headers.get("x-user-role") || "").trim().toUpperCase();
  return role === "N3" || role === "RECTORATE";
}

function getCutoffDate(range) {
  const now = new Date();
  if (range === "90d") {
    return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  }
  if (range === "all") {
    return null;
  }
  // default: 30d
  return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
}

/**
 * Extract department/specialty label from an EmailOutbox exclusion entry
 * by matching known student names/emails or group specialties.
 */
function inferDepartment(emailRow, studentSpecialtyList) {
  const haystack = `${emailRow.subject || ""} ${emailRow.body || ""}`.toLowerCase();

  for (const item of studentSpecialtyList) {
    if (
      (item.name && haystack.includes(item.name.toLowerCase())) ||
      (item.email && haystack.includes(item.email.toLowerCase()))
    ) {
      return item.specialty;
    }
  }

  const deptMatch = /department[:\s]+([a-zA-Z0-9\s&-]+)/i.exec(emailRow.body || "");
  if (deptMatch && deptMatch[1]) {
    return deptMatch[1].trim();
  }

  return "Computer Science";
}

export async function GET(request) {
  try {
    if (!isRectorate(request)) {
      return NextResponse.json(
        { error: "Access denied. Rectorate (N3) role required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawRange = (searchParams.get("range") || "30d").trim().toLowerCase();
    const range = ["30d", "90d", "all"].includes(rawRange) ? rawRange : "30d";
    const cutoff = getCutoffDate(range);

    const [allExclusionEmails, students] = await Promise.all([
      prisma.emailOutbox.findMany({
        where: {
          OR: [
            { subject: { contains: "Exclusion", mode: "insensitive" } },
            { body: { contains: "exclusion", mode: "insensitive" } },
          ],
          ...(cutoff ? { sentAt: { gte: cutoff } } : {}),
        },
        orderBy: { sentAt: "asc" },
      }),
      prisma.user.findMany({
        where: { role: "STUDENT" },
        select: {
          name: true,
          email: true,
          group: { select: { specialty: true } },
        },
      }),
    ]);

    const studentSpecialtyList = students.map((s) => ({
      name: s.name,
      email: s.email,
      specialty: s.group?.specialty || "Computer Science",
    }));

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const overTimeMap = new Map();
    const byDeptMap = new Map();
    let thisMonth = 0;

    for (const row of allExclusionEmails) {
      const sentDate = new Date(row.sentAt);
      if (sentDate >= startOfMonth) {
        thisMonth += 1;
      }

      const dayKey = sentDate.toISOString().slice(0, 10);
      overTimeMap.set(dayKey, (overTimeMap.get(dayKey) || 0) + 1);

      const dept = inferDepartment(row, studentSpecialtyList);
      byDeptMap.set(dept, (byDeptMap.get(dept) || 0) + 1);
    }

    const requestsOverTime = Array.from(overTimeMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));

    const requestsByDepartment = Array.from(byDeptMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([department, count]) => ({ department, count }));

    return NextResponse.json(
      {
        range,
        kpis: {
          totalRequests: allExclusionEmails.length,
          thisMonth,
          departmentsConcerned: byDeptMap.size,
        },
        requestsOverTime,
        requestsByDepartment,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/n3/stats error:", error);
    return NextResponse.json(
      { error: "Failed to compute N3 exclusion analytics." },
      { status: 500 }
    );
  }
}
