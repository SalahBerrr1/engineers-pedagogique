import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import {
  authorizeAttendanceExport,
  loadSessionGroupStudents,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";
import { formatStudentMatricule } from "@/lib/attendanceImport";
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

const EXPORT_LABELS = {
  en: {
    sheetName: "Attendance",
    title: "PUI Pédagogie — Attendance Sheet",
    sourceImported: "Imported CSV",
    sourcePlatform: "Platform QR",
    course: "Course",
    group: "Group",
    schedule: "Date / Schedule",
    teacher: "Teacher",
    generatedAt: "Generated At",
    sourceFile: "Source File",
    matricule: "Matricule",
    name: "Student Name",
    status: "Status",
    scanTime: "Scan Time",
    present: "PRESENT",
    absent: "ABSENT",
    totals: "Totals",
    presentLabel: "Present",
    absentLabel: "Absent",
    totalStudents: "Total Students",
  },
  fr: {
    sheetName: "Présence",
    title: "PUI Pédagogie — Feuille de présence",
    sourceImported: "CSV importé",
    sourcePlatform: "QR Plateforme",
    course: "Module",
    group: "Groupe",
    schedule: "Date / Horaire",
    teacher: "Enseignant",
    generatedAt: "Généré le",
    sourceFile: "Fichier source",
    matricule: "Matricule",
    name: "Nom de l'étudiant",
    status: "Statut",
    scanTime: "Heure de scan",
    present: "PRÉSENT",
    absent: "ABSENT",
    totals: "Totaux",
    presentLabel: "Présents",
    absentLabel: "Absents",
    totalStudents: "Total étudiants",
  },
  ar: {
    sheetName: "الحضور",
    title: "PUI Pédagogie — ورقة الحضور",
    sourceImported: "ملف CSV مستورد",
    sourcePlatform: "رمز QR للمنصة",
    course: "المقياس",
    group: "الفوج",
    schedule: "التاريخ / التوقيت",
    teacher: "الأستاذ",
    generatedAt: "تاريخ التصدير",
    sourceFile: "الملف المصدر",
    matricule: "رقم التسجيل",
    name: "اسم الطالب",
    status: "الحالة",
    scanTime: "وقت المسح",
    present: "حاضر",
    absent: "غائب",
    totals: "المجموع",
    presentLabel: "الحاضرون",
    absentLabel: "الغائبون",
    totalStudents: "إجمالي الطلبة",
  },
};

function toWinAnsiSafe(text) {
  return String(text ?? "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/[–—]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function formatDateTime(value) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toISOString().replace("T", " ").slice(0, 19);
}

async function buildPdfBuffer({ meta, rows, isPlatform, locale = "en" }) {
  const isArabic = locale === "ar";
  const labels = EXPORT_LABELS[locale] || EXPORT_LABELS.en;
  const pdfDoc = await PDFDocument.create();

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

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 44;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawTextLine = (text, x, yPos, options = {}) => {
    const size = options.size || 10;
    const font = options.bold ? fontBold : fontRegular;
    const color = options.color || rgb(0.1, 0.14, 0.2);

    if (isArabic) {
      const shaped = prepareArabicForPdf(String(text ?? ""));
      const textWidth = font.widthOfTextAtSize(shaped, size);
      const drawX = options.alignRight ? x - textWidth : x;
      page.drawText(shaped, { x: drawX, y: yPos, size, font, color });
      return;
    }

    page.drawText(toWinAnsiSafe(text), {
      x,
      y: yPos,
      size,
      font,
      color,
    });
  };

  const rightEdge = pageWidth - margin;

  drawTextLine(
    `${labels.title} (${meta.sourceLabel})`,
    isArabic ? rightEdge : margin,
    y,
    {
      size: isArabic ? 14 : 15,
      bold: true,
      color: rgb(0.12, 0.28, 0.62),
      alignRight: isArabic,
    }
  );
  y -= 22;

  const metaLines = [
    `${labels.course}: ${meta.course}`,
    `${labels.group}: ${meta.group}`,
    `${labels.schedule}: ${meta.dateLabel}`,
    `${labels.teacher}: ${meta.teacherName}`,
    `${labels.generatedAt}: ${meta.generatedAt}`,
  ];
  if (meta.importFileName) {
    metaLines.push(`${labels.sourceFile}: ${meta.importFileName}`);
  }

  for (const line of metaLines) {
    drawTextLine(line, isArabic ? rightEdge : margin, y, {
      size: 9.5,
      alignRight: isArabic,
    });
    y -= 15;
  }

  y -= 8;

  const cols = isArabic
    ? isPlatform
      ? {
          matricule: rightEdge - 4,
          name: rightEdge - 98,
          status: rightEdge - 295,
          scanTime: rightEdge - 375,
        }
      : {
          matricule: rightEdge - 4,
          name: rightEdge - 115,
          status: rightEdge - 395,
        }
    : isPlatform
    ? {
        matricule: margin + 4,
        name: margin + 99,
        status: margin + 289,
        scanTime: margin + 374,
      }
    : {
        matricule: margin + 4,
        name: margin + 114,
        status: margin + 394,
      };

  const drawTableHeader = () => {
    page.drawRectangle({
      x: margin,
      y: y - 4,
      width: pageWidth - margin * 2,
      height: 20,
      color: rgb(0.93, 0.95, 0.98),
    });
    drawTextLine(labels.matricule, cols.matricule, y + 2, {
      size: 9.5,
      bold: true,
      alignRight: isArabic,
    });
    drawTextLine(labels.name, cols.name, y + 2, {
      size: 9.5,
      bold: true,
      alignRight: isArabic,
    });
    drawTextLine(labels.status, cols.status, y + 2, {
      size: 9.5,
      bold: true,
      alignRight: isArabic,
    });
    if (isPlatform) {
      drawTextLine(labels.scanTime, cols.scanTime, y + 2, {
        size: 9.5,
        bold: true,
        alignRight: isArabic,
      });
    }
    y -= 22;
  };

  drawTableHeader();

  for (let i = 0; i < rows.length; i += 1) {
    if (y < margin + 60) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawTableHeader();
    }

    const row = rows[i];
    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - 4,
        width: pageWidth - margin * 2,
        height: 18,
        color: rgb(0.98, 0.98, 0.99),
      });
    }

    const statusColor =
      row.status === "PRESENT"
        ? rgb(0.05, 0.52, 0.3)
        : rgb(0.75, 0.14, 0.14);
    const localizedStatus =
      row.status === "PRESENT" ? labels.present : labels.absent;

    drawTextLine(row.matricule, cols.matricule, y + 1, {
      size: 9,
      alignRight: isArabic,
    });
    drawTextLine(row.name.slice(0, 36), cols.name, y + 1, {
      size: 9,
      alignRight: isArabic,
    });
    drawTextLine(localizedStatus, cols.status, y + 1, {
      size: 9,
      bold: true,
      color: statusColor,
      alignRight: isArabic,
    });
    if (isPlatform) {
      drawTextLine(row.scanTime || "-", cols.scanTime, y + 1, {
        size: 8.5,
        alignRight: isArabic,
      });
    }
    y -= 18;
  }

  if (y < margin + 40) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
  }
  y -= 12;
  page.drawLine({
    start: { x: margin, y: y + 14 },
    end: { x: pageWidth - margin, y: y + 14 },
    thickness: 1,
    color: rgb(0.8, 0.84, 0.9),
  });

  const presentCount = rows.filter((r) => r.status === "PRESENT").length;
  const absentCount = rows.filter((r) => r.status === "ABSENT").length;
  drawTextLine(
    `${labels.totals} - ${labels.presentLabel}: ${presentCount} | ${labels.absentLabel}: ${absentCount} | ${labels.totalStudents}: ${rows.length}`,
    isArabic ? rightEdge : margin,
    y - 2,
    {
      size: 10.5,
      bold: true,
      color: rgb(0.1, 0.14, 0.2),
      alignRight: isArabic,
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

async function buildXlsxBuffer({ meta, rows, isPlatform, locale = "en" }) {
  const isArabic = locale === "ar";
  const labels = EXPORT_LABELS[locale] || EXPORT_LABELS.en;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PUI Pedagogie";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(labels.sheetName, {
    views: isArabic ? [{ rightToLeft: true }] : [],
  });

  sheet.addRow([`${labels.title} (${meta.sourceLabel})`]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.addRow([labels.course, meta.course]);
  sheet.addRow([labels.group, meta.group]);
  sheet.addRow([labels.schedule, meta.dateLabel]);
  sheet.addRow([labels.teacher, meta.teacherName]);
  sheet.addRow([labels.generatedAt, meta.generatedAt]);
  if (meta.importFileName) {
    sheet.addRow([labels.sourceFile, meta.importFileName]);
  }
  sheet.addRow([]);

  const headerTitles = isPlatform
    ? [labels.matricule, labels.name, labels.status, labels.scanTime]
    : [labels.matricule, labels.name, labels.status];
  const headerRow = sheet.addRow(headerTitles);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    if (isArabic) {
      cell.alignment = { horizontal: "right" };
    }
  });

  for (const row of rows) {
    const localizedStatus =
      row.status === "PRESENT" ? labels.present : labels.absent;
    const values = isPlatform
      ? [row.matricule, row.name, localizedStatus, row.scanTime || "-"]
      : [row.matricule, row.name, localizedStatus];
    const dataRow = sheet.addRow(values);
    if (isArabic) {
      dataRow.eachCell((cell) => {
        cell.alignment = { horizontal: "right" };
      });
    }
  }

  sheet.addRow([]);

  const presentCount = rows.filter((r) => r.status === "PRESENT").length;
  const absentCount = rows.filter((r) => r.status === "ABSENT").length;
  const footerRow = sheet.addRow([
    labels.totals,
    `${labels.presentLabel}: ${presentCount}`,
    `${labels.absentLabel}: ${absentCount}`,
    ...(isPlatform ? [`${labels.totalStudents}: ${rows.length}`] : []),
  ]);
  footerRow.font = { bold: true };

  sheet.getColumn(1).width = 18;
  sheet.getColumn(2).width = 32;
  sheet.getColumn(3).width = 16;
  if (isPlatform) {
    sheet.getColumn(4).width = 24;
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = Number(searchParams.get("sessionId"));
    const source = (searchParams.get("source") || "").trim().toLowerCase();
    const format = (searchParams.get("format") || "").trim().toLowerCase();
    const rawStatusFilter = (searchParams.get("statusFilter") || "ALL").trim().toUpperCase();
    const statusFilter = ["ALL", "PRESENT", "ABSENT"].includes(rawStatusFilter)
      ? rawStatusFilter
      : "ALL";
    const rawLocale = (searchParams.get("locale") || "en").trim().toLowerCase();
    const locale = ["en", "fr", "ar"].includes(rawLocale) ? rawLocale : "en";
    const labels = EXPORT_LABELS[locale] || EXPORT_LABELS.en;

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json(
        { error: "Valid sessionId query parameter is required." },
        { status: 400 }
      );
    }

    if (source !== "imported" && source !== "platform") {
      return NextResponse.json(
        { error: "source must be 'imported' or 'platform'." },
        { status: 400 }
      );
    }

    if (format !== "pdf" && format !== "xlsx") {
      return NextResponse.json(
        { error: "format must be 'pdf' or 'xlsx'." },
        { status: 400 }
      );
    }

    const session = await loadSessionWithContext(sessionId);
    if (!session) {
      return NextResponse.json(
        { error: "Session not found." },
        { status: 404 }
      );
    }

    const auth = await authorizeAttendanceExport(request, session);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    let rows = [];
    let importFileName = null;

    if (source === "imported") {
      const latestImport = await prisma.attendanceImport.findFirst({
        where: { sessionId },
        include: {
          rows: { orderBy: { id: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });

      if (!latestImport) {
        return NextResponse.json(
          { error: "No imported CSV attendance sheet exists for this session." },
          { status: 404 }
        );
      }

      importFileName = latestImport.fileName;
      rows = latestImport.rows.map((r) => ({
        matricule: r.studentIdentifier,
        name: r.studentName,
        status: r.status,
      }));
    } else {
      const [students, latestAttendanceSession] = await Promise.all([
        loadSessionGroupStudents(session),
        prisma.attendanceSession.findFirst({
          where: { sessionId },
          include: { records: true },
          orderBy: { id: "desc" },
        }),
      ]);

      const recordByStudent = new Map(
        (latestAttendanceSession?.records || []).map((r) => [r.studentId, r])
      );

      rows = students.map((student) => {
        const rec = recordByStudent.get(student.id);
        return {
          matricule: formatStudentMatricule(student),
          name: student.name,
          status: rec?.status || "ABSENT",
          scanTime: rec?.scannedAt ? formatDateTime(rec.scannedAt) : "-",
        };
      });
    }

    if (statusFilter !== "ALL") {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    const filterSuffix =
      statusFilter === "PRESENT"
        ? ` — ${labels.presentLabel}`
        : statusFilter === "ABSENT"
          ? ` — ${labels.absentLabel}`
          : "";

    const meta = {
      sourceLabel: `${
        source === "imported" ? labels.sourceImported : labels.sourcePlatform
      }${filterSuffix}`,
      course: session.module?.name || `Module #${session.moduleId}`,
      group: session.group?.name || "All Groups (CM)",
      dateLabel: `${session.day || "-"} ${session.time || ""}`.trim(),
      teacherName: session.teacher?.name || "Faculty Member",
      generatedAt: formatDateTime(new Date()),
      importFileName,
    };

    const isPlatform = source === "platform";
    const safeCourseSlug = meta.course
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const statusSlug = statusFilter === "ALL" ? "" : `-${statusFilter.toLowerCase()}`;
    const baseFileName = `attendance-${source}${statusSlug}-${safeCourseSlug || "session"}-${sessionId}`;

    if (format === "pdf") {
      const pdfBuffer = await buildPdfBuffer({
        meta,
        rows,
        isPlatform,
        locale,
      });
      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseFileName}.pdf"`,
        },
      });
    }

    const xlsxBuffer = await buildXlsxBuffer({
      meta,
      rows,
      isPlatform,
      locale,
    });
    return new NextResponse(xlsxBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseFileName}.xlsx"`,
      },
    });
  } catch (error) {
    console.error("GET /api/attendance/export error:", error);
    return NextResponse.json(
      { error: "Failed to export attendance sheet." },
      { status: 500 }
    );
  }
}
