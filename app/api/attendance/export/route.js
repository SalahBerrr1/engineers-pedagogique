import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import {
  authorizeAttendanceExport,
  loadSessionGroupStudents,
  loadSessionWithContext,
} from "@/lib/attendanceAuth";
import { formatStudentMatricule } from "@/lib/attendanceImport";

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

async function buildPdfBuffer({ meta, rows, isPlatform }) {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 44;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawTextLine = (text, x, yPos, options = {}) => {
    page.drawText(toWinAnsiSafe(text), {
      x,
      y: yPos,
      size: options.size || 10,
      font: options.bold ? fontBold : fontRegular,
      color: options.color || rgb(0.1, 0.14, 0.2),
    });
  };

  drawTextLine(
    `PUI Pedagogie - Attendance Sheet (${meta.sourceLabel})`,
    margin,
    y,
    { size: 15, bold: true, color: rgb(0.12, 0.28, 0.62) }
  );
  y -= 22;

  const metaLines = [
    `Course: ${meta.course}`,
    `Group: ${meta.group}`,
    `Schedule / Date: ${meta.dateLabel}`,
    `Teacher: ${meta.teacherName}`,
    `Generated at: ${meta.generatedAt}`,
  ];
  if (meta.importFileName) {
    metaLines.push(`Source File: ${meta.importFileName}`);
  }

  for (const line of metaLines) {
    drawTextLine(line, margin, y, { size: 9.5 });
    y -= 14;
  }

  y -= 8;

  const cols = isPlatform
    ? {
        matricule: margin,
        name: margin + 95,
        status: margin + 285,
        scanTime: margin + 370,
      }
    : { matricule: margin, name: margin + 110, status: margin + 390 };

  const drawTableHeader = () => {
    page.drawRectangle({
      x: margin,
      y: y - 4,
      width: pageWidth - margin * 2,
      height: 20,
      color: rgb(0.93, 0.95, 0.98),
    });
    drawTextLine("Matricule", cols.matricule + 4, y + 2, {
      size: 9.5,
      bold: true,
    });
    drawTextLine("Student Name", cols.name + 4, y + 2, {
      size: 9.5,
      bold: true,
    });
    drawTextLine("Status", cols.status + 4, y + 2, { size: 9.5, bold: true });
    if (isPlatform) {
      drawTextLine("Scan Time", cols.scanTime + 4, y + 2, {
        size: 9.5,
        bold: true,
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

    drawTextLine(row.matricule, cols.matricule + 4, y + 1, { size: 9 });
    drawTextLine(row.name.slice(0, 36), cols.name + 4, y + 1, { size: 9 });
    drawTextLine(row.status, cols.status + 4, y + 1, {
      size: 9,
      bold: true,
      color: statusColor,
    });
    if (isPlatform) {
      drawTextLine(row.scanTime || "-", cols.scanTime + 4, y + 1, {
        size: 8.5,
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
    `Totals - Present: ${presentCount}   |   Absent: ${absentCount}   |   Total Students: ${rows.length}`,
    margin,
    y - 2,
    { size: 10.5, bold: true, color: rgb(0.1, 0.14, 0.2) }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

async function buildXlsxBuffer({ meta, rows, isPlatform }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PUI Pedagogie";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Attendance");

  sheet.addRow([`PUI Pédagogie — Attendance Sheet (${meta.sourceLabel})`]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.addRow(["Course", meta.course]);
  sheet.addRow(["Group", meta.group]);
  sheet.addRow(["Date / Schedule", meta.dateLabel]);
  sheet.addRow(["Teacher", meta.teacherName]);
  sheet.addRow(["Generated At", meta.generatedAt]);
  if (meta.importFileName) {
    sheet.addRow(["Source File", meta.importFileName]);
  }
  sheet.addRow([]);

  const headerTitles = isPlatform
    ? ["Matricule", "Name", "Status", "Scan Time"]
    : ["Matricule", "Name", "Status"];
  const headerRow = sheet.addRow(headerTitles);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
  });

  for (const row of rows) {
    const values = isPlatform
      ? [row.matricule, row.name, row.status, row.scanTime || "-"]
      : [row.matricule, row.name, row.status];
    sheet.addRow(values);
  }

  sheet.addRow([]);

  const presentCount = rows.filter((r) => r.status === "PRESENT").length;
  const absentCount = rows.filter((r) => r.status === "ABSENT").length;
  const footerRow = sheet.addRow([
    "Totals",
    `Present: ${presentCount}`,
    `Absent: ${absentCount}`,
    ...(isPlatform ? [`Total: ${rows.length}`] : []),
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

    const meta = {
      sourceLabel: source === "imported" ? "Imported CSV" : "Platform QR",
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
    const baseFileName = `attendance-${source}-${safeCourseSlug || "session"}-${sessionId}`;

    if (format === "pdf") {
      const pdfBuffer = await buildPdfBuffer({ meta, rows, isPlatform });
      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseFileName}.pdf"`,
        },
      });
    }

    const xlsxBuffer = await buildXlsxBuffer({ meta, rows, isPlatform });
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
