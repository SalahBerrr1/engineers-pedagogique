import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getRemainingWorkingDaysInfo } from "@/lib/justification";
import { autoCloseAllExpiredOpenSessions } from "@/lib/attendance";
import { sendNotification } from "@/lib/notifications";

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["STUDENT"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const requestedStudentId = searchParams.get("studentId");
    if (
      requestedStudentId !== null &&
      requestedStudentId !== "" &&
      Number(requestedStudentId) !== actor.id
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const requestedEmail = (searchParams.get("email") || "").trim().toLowerCase();
    if (requestedEmail && requestedEmail !== actor.email) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const student = await prisma.user.findUnique({
      where: { id: actor.id },
      include: { group: true },
    });

    if (!student || student.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Student account not found." },
        { status: 404 }
      );
    }

    await autoCloseAllExpiredOpenSessions();

    const setting = await prisma.systemSetting.findFirst({ orderBy: { id: "asc" } });
    const absenceLimit = setting?.absenceLimit ?? 6;
    const justificationDays = setting?.justificationDays ?? 3;

    const records = await prisma.attendanceRecord.findMany({
      where: { studentId: student.id },
      include: {
        justification: true,
        attendanceSession: {
          include: {
            session: {
              include: {
                module: true,
                teacher: true,
                room: true,
              },
            },
          },
        },
      },
      orderBy: { scannedAt: "desc" },
    });

    const presentCount = records.filter((r) => r.status === "PRESENT").length;
    const absentRecords = records.filter(
      (r) =>
        r.status === "ABSENT" && r.attendanceSession?.status === "CLOSED"
    );
    const absentCount = absentRecords.length;
    const totalSessions = presentCount + absentCount;

    // Trigger EmailOutbox alerts & ExclusionRequest when thresholds are reached
    if (absentCount >= 5) {
      const warningSubject = "Warning: 5 Absences Reached";
      const existingWarning = await prisma.emailOutbox.findFirst({
        where: { to: student.email, subject: warningSubject },
      });
      if (!existingWarning) {
        await sendNotification(
          "ABSENCE_WARNING",
          student.email,
          warningSubject,
          "Warning: You have reached 5 absences. One more will trigger an exclusion request."
        );
      }
    }

    if (absentCount >= absenceLimit) {
      const urgentSubject = "URGENT: Exclusion Request Sent to Rectorate";
      const existingUrgent = await prisma.emailOutbox.findFirst({
        where: { to: student.email, subject: urgentSubject },
      });
      if (!existingUrgent) {
        await sendNotification(
          "EXCLUSION_ESCALATED",
          student.email,
          urgentSubject,
          `URGENT: You have reached ${absenceLimit} absences. An exclusion request has been sent to the Rectorate.`
        );
      }

      const existingExclusion = await prisma.exclusionRequest.findFirst({
        where: { studentId: student.id },
      });
      if (!existingExclusion) {
        await prisma.exclusionRequest.create({
          data: {
            studentId: student.id,
            status: "PENDING",
            reason: `Reached ${absentCount} absences (limit: ${absenceLimit}).`,
          },
        });
      }
    }

    const absences = absentRecords.map((rec) => {
      const sess = rec.attendanceSession?.session;
      const deadlineInfo = getRemainingWorkingDaysInfo(rec.scannedAt, justificationDays);

      let justificationStatus = "Unjustified";
      if (rec.justification?.status === "PENDING") justificationStatus = "Pending";
      if (rec.justification?.status === "ACCEPTED") justificationStatus = "Accepted";
      if (rec.justification?.status === "REJECTED") justificationStatus = "Rejected";

      return {
        id: rec.id,
        date: rec.scannedAt,
        day: sess?.day || null,
        time: sess?.time || null,
        moduleName: sess?.module?.name || "Class Session",
        teacherName: sess?.teacher?.name || "Faculty",
        roomCode: sess?.room?.code || "TBA",
        justificationStatus,
        justification: rec.justification,
        deadline: deadlineInfo.deadline,
        isExpired: deadlineInfo.isExpired,
        daysLeft: deadlineInfo.daysLeft,
        deadlineLabel: deadlineInfo.label,
      };
    });

    return NextResponse.json(
      {
        student: {
          id: student.id,
          name: student.name,
          email: student.email,
          groupName: student.group?.name || "Unassigned",
        },
        totalSessions,
        presentCount,
        absentCount,
        absenceLimit,
        absences,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/absences/student error:", error);
    return NextResponse.json(
      { error: "Failed to load student absences." },
      { status: 500 }
    );
  }
}
