import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { generateWorkingTimeSlots } from "@/lib/timetable";
import { prepareArabicForPdf } from "@/lib/arabicPdf";

let cachedArabicFontBytes = null;
function loadArabicFontBytes() {
  if (cachedArabicFontBytes) return cachedArabicFontBytes;
  const fontPath = path.join(
    process.cwd(),
    "fonts",
    "NotoSansArabic-Regular.ttf"
  );
  cachedArabicFontBytes = fs.readFileSync(fontPath);
  return cachedArabicFontBytes;
}

function toWinAnsiSafe(text) {
  return String(text ?? "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/[–—]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function truncateText(text, maxChars) {
  const s = String(text || "").trim();
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(1, maxChars - 1))}…`;
}

export async function GET(request) {
  try {
    const { actor, response } = await requireRole(request, ["STUDENT", "TEACHER", "N1", "N2"]);
    if (response) return response;

    const { searchParams } = new URL(request.url);
    const rawLocale = (searchParams.get("locale") || "en").trim().toLowerCase();
    const locale = ["en", "fr", "ar"].includes(rawLocale) ? rawLocale : "en";
    const isArabic = locale === "ar";
    const rawMode = (searchParams.get("mode") || "NORMAL").trim().toUpperCase();
    const mode = ["NORMAL", "RAMADAN", "EXAM"].includes(rawMode) ? rawMode : "NORMAL";

    const where = { mode };
    if (actor.role === "STUDENT") {
      if (actor.groupId) {
        where.OR = [
          { groupId: actor.groupId },
          actor.group
            ? {
                groupId: null,
                type: "CM",
                module: {
                  year: actor.group.year,
                  specialty: actor.group.specialty,
                },
              }
            : { groupId: null, type: "CM" },
        ];
        where.status = { in: ["PUBLISHED", "CANCELLED", "TEACHER_ABSENT"] };
      } else {
        where.groupId = -1;
      }
    } else if (actor.role === "TEACHER") {
      where.teacherId = actor.id;
    }

    const [sessions, config] = await Promise.all([
      prisma.session.findMany({
        where,
        include: { module: true, group: true, teacher: true, room: true },
        orderBy: { id: "asc" },
      }),
      prisma.timetableConfig.findFirst({ orderBy: { id: "asc" } }),
    ]);

    const workingDays =
      Array.isArray(config?.workingDays) && config.workingDays.length > 0
        ? config.workingDays
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

    const timeSlots = generateWorkingTimeSlots(
      config?.startTime || "08:00",
      config?.endTime || "17:00",
      {
        sessionDuration: config?.sessionDuration ?? 90,
        breakDuration: config?.breakDuration ?? 10,
        lunchDuration: config?.lunchDuration ?? 60,
      }
    ).map((s) => s.time);

    // Landscape A4
    const pdfDoc = await PDFDocument.create();
    const pageWidth = 841.89;
    const pageHeight = 595.28;
    const margin = 32;
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    let fontRegular;
    let fontBold;
    if (isArabic) {
      pdfDoc.registerFontkit(fontkit);
      const arabicFont = await pdfDoc.embedFont(loadArabicFontBytes());
      fontRegular = arabicFont;
      fontBold = arabicFont;
    } else {
      fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    }

    const drawText = (text, x, y, opts = {}) => {
      const size = opts.size || 9;
      const font = opts.bold ? fontBold : fontRegular;
      const color = opts.color || rgb(0.1, 0.14, 0.2);
      const str = isArabic ? prepareArabicForPdf(String(text ?? "")) : toWinAnsiSafe(text);
      page.drawText(str, { x, y, size, font, color });
    };

    const groupTitle =
      actor.group?.name || config?.department || "Weekly Timetable";
    const academicYear = config?.academicYear || "2025-2026";
    const semester = config?.semester || "S1";

    // Header
    drawText(
      `PUI Pedagogie — ${groupTitle} Weekly Timetable`,
      margin,
      pageHeight - margin - 14,
      { size: 15, bold: true, color: rgb(0.08, 0.14, 0.28) }
    );
    drawText(
      `Student: ${actor.name}  |  Academic Year: ${academicYear}  |  Semester: ${semester}  |  Mode: ${mode}`,
      margin,
      pageHeight - margin - 30,
      { size: 9, color: rgb(0.35, 0.4, 0.48) }
    );

    // Legend (top-right)
    const legendItems = [
      { label: "CM", color: rgb(0.23, 0.51, 0.96) },
      { label: "TD", color: rgb(0.06, 0.72, 0.51) },
      { label: "TP", color: rgb(0.55, 0.36, 0.96) },
      { label: "Cancelled", color: rgb(0.86, 0.15, 0.15) },
    ];
    let lx = pageWidth - margin - 245;
    const ly = pageHeight - margin - 14;
    for (const item of legendItems) {
      page.drawRectangle({ x: lx, y: ly, width: 8, height: 8, color: item.color });
      drawText(item.label, lx + 11, ly + 1, { size: 8, bold: true, color: rgb(0.2, 0.25, 0.33) });
      lx += item.label === "Cancelled" ? 72 : 52;
    }

    // Grid dimensions
    const gridTop = pageHeight - margin - 46;
    const gridBottom = margin + 16;
    const gridWidth = pageWidth - margin * 2;
    const timeColWidth = 86;
    const dayColWidth = (gridWidth - timeColWidth) / Math.max(1, workingDays.length);
    const headerHeight = 24;
    const rowCount = Math.max(1, timeSlots.length);
    const rowHeight = Math.min(84, (gridTop - gridBottom - headerHeight) / rowCount);

    // Draw header row
    page.drawRectangle({
      x: margin,
      y: gridTop - headerHeight,
      width: gridWidth,
      height: headerHeight,
      color: rgb(0.95, 0.96, 0.98),
      borderColor: rgb(0.82, 0.85, 0.9),
      borderWidth: 0.7,
    });
    drawText("TIME", margin + 22, gridTop - headerHeight + 8, {
      size: 8.5,
      bold: true,
      color: rgb(0.3, 0.35, 0.44),
    });

    workingDays.forEach((dayName, dIdx) => {
      const x = margin + timeColWidth + dIdx * dayColWidth;
      page.drawLine({
        start: { x, y: gridTop },
        end: { x, y: gridTop - headerHeight - rowCount * rowHeight },
        thickness: 0.6,
        color: rgb(0.82, 0.85, 0.9),
      });
      drawText(dayName.toUpperCase(), x + 10, gridTop - headerHeight + 8, {
        size: 8.5,
        bold: true,
        color: rgb(0.15, 0.2, 0.3),
      });
    });

    // Draw rows and cells
    timeSlots.forEach((slot, rIdx) => {
      const rowTop = gridTop - headerHeight - rIdx * rowHeight;
      const rowBottom = rowTop - rowHeight;

      // Time column cell
      page.drawRectangle({
        x: margin,
        y: rowBottom,
        width: timeColWidth,
        height: rowHeight,
        color: rgb(0.97, 0.98, 0.99),
        borderColor: rgb(0.82, 0.85, 0.9),
        borderWidth: 0.6,
      });
      drawText(slot, margin + 8, rowBottom + rowHeight / 2 - 4, {
        size: 8,
        bold: true,
        color: rgb(0.28, 0.33, 0.42),
      });

      // Day cells
      workingDays.forEach((dayName, dIdx) => {
        const cellX = margin + timeColWidth + dIdx * dayColWidth;
        page.drawRectangle({
          x: cellX,
          y: rowBottom,
          width: dayColWidth,
          height: rowHeight,
          borderColor: rgb(0.82, 0.85, 0.9),
          borderWidth: 0.6,
        });

        const cellSessions = sessions.filter(
          (s) => s.day === dayName && s.time === slot
        );
        if (cellSessions.length === 0) return;

        const pad = 4;
        const cardH = Math.max(
          20,
          (rowHeight - pad * (cellSessions.length + 1)) / cellSessions.length
        );

        cellSessions.forEach((sess, sIdx) => {
          const cardTop = rowTop - pad - sIdx * (cardH + pad);
          const cardY = cardTop - cardH;
          const isCancelled =
            sess.status === "CANCELLED" || sess.status === "TEACHER_ABSENT";

          const fillColor = isCancelled
            ? rgb(0.99, 0.92, 0.92)
            : sess.type === "CM"
              ? rgb(0.92, 0.96, 1)
              : sess.type === "TD"
                ? rgb(0.91, 0.98, 0.95)
                : rgb(0.95, 0.92, 1);

          const borderColor = isCancelled
            ? rgb(0.94, 0.6, 0.6)
            : sess.type === "CM"
              ? rgb(0.58, 0.77, 0.99)
              : sess.type === "TD"
                ? rgb(0.43, 0.85, 0.71)
                : rgb(0.77, 0.66, 0.99);

          const textColor = isCancelled
            ? rgb(0.55, 0.1, 0.1)
            : sess.type === "CM"
              ? rgb(0.1, 0.25, 0.55)
              : sess.type === "TD"
                ? rgb(0.05, 0.36, 0.26)
                : rgb(0.32, 0.15, 0.58);

          page.drawRectangle({
            x: cellX + pad,
            y: cardY,
            width: dayColWidth - pad * 2,
            height: cardH,
            color: fillColor,
            borderColor,
            borderWidth: 0.8,
          });

          const modName = truncateText(
            sess.module?.name || `Module #${sess.moduleId}`,
            22
          );
          const line2 = truncateText(
            `${sess.type} · ${sess.room?.code || "TBD"}`,
            24
          );
          const line3 = truncateText(sess.teacher?.name || "TBA", 24);

          drawText(modName, cellX + pad + 4, cardTop - 11, {
            size: 7.5,
            bold: true,
            color: textColor,
          });
          if (cardH >= 28) {
            drawText(line2, cellX + pad + 4, cardTop - 21, {
              size: 7,
              color: textColor,
            });
          }
          if (cardH >= 38) {
            drawText(line3, cellX + pad + 4, cardTop - 31, {
              size: 6.8,
              color: rgb(0.3, 0.35, 0.42),
            });
          }
        });
      });
    });

    // Footer
    drawText(
      `Generated by PUI Pedagogie on ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC`,
      margin,
      margin,
      { size: 7.5, color: rgb(0.5, 0.55, 0.62) }
    );

    const pdfBytes = await pdfDoc.save();
    const safeGroup = groupTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="timetable-${safeGroup || "student"}.pdf"`,
      },
    });
  } catch (error) {
    console.error("GET /api/timetable/export error:", error);
    return NextResponse.json(
      { error: "Failed to export timetable PDF." },
      { status: 500 }
    );
  }
}
