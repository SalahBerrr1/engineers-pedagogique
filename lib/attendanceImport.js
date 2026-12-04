/**
 * Pure JavaScript CSV parsing, student matricule formatting, and row validation
 * for Teacher Attendance CSV imports.
 */

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const REQUIRED_COLUMNS = ["matricule", "name", "status"];

/**
 * Deterministic matricule derived from User.id (additive, does not alter User schema).
 */
export function formatStudentMatricule(student) {
  if (!student || student.id == null) return "";
  return `ETU-${String(student.id).padStart(4, "0")}`;
}

/**
 * Normalize status values: PRESENT / P -> "PRESENT", ABSENT / A -> "ABSENT".
 * Returns null if invalid.
 */
export function normalizeAttendanceStatus(raw) {
  const val = String(raw ?? "")
    .trim()
    .toUpperCase();
  if (val === "PRESENT" || val === "P") return "PRESENT";
  if (val === "ABSENT" || val === "A") return "ABSENT";
  return null;
}

/**
 * Escape a single CSV cell value (RFC-4180).
 */
export function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Detect delimiter from header line (supports comma or semicolon from French Excel).
 */
function detectDelimiter(headerLine) {
  let commaCount = 0;
  let semiCount = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commaCount += 1;
      if (ch === ";") semiCount += 1;
    }
  }
  return semiCount > commaCount ? ";" : ",";
}

/**
 * Pure JS RFC-4180 CSV parser supporting quoted fields, escaped quotes, BOM,
 * CRLF/LF, and comma or semicolon delimiters.
 */
export function parseCsvText(rawText) {
  const text = String(rawText ?? "").replace(/^\uFEFF/, "");
  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectDelimiter(firstLine);

  const rows = [];
  let currentRow = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((row) =>
    row.some((cell) => String(cell ?? "").trim() !== "")
  );

  if (nonEmptyRows.length === 0) {
    return { headers: [], records: [] };
  }

  const headers = nonEmptyRows[0].map((h) => String(h ?? "").trim().toLowerCase());
  const records = nonEmptyRows.slice(1).map((cells, idx) => {
    const obj = {};
    headers.forEach((h, colIdx) => {
      obj[h] = String(cells[colIdx] ?? "").trim();
    });
    return {
      rowNumber: idx + 2,
      raw: obj,
    };
  });

  return { headers, records };
}

/**
 * Validate parsed CSV rows against the students belonging to the session's group.
 */
export function validateAttendanceCsv(rawText, groupStudents) {
  const { headers, records } = parseCsvText(rawText);

  const missingColumns = REQUIRED_COLUMNS.filter(
    (col) => !headers.includes(col)
  );
  if (missingColumns.length > 0) {
    return {
      missingColumns,
      validRows: [],
      errorRows: [],
      unmatchedStudents: groupStudents.map((s) => ({
        studentId: s.id,
        matricule: formatStudentMatricule(s),
        name: s.name,
        email: s.email,
      })),
    };
  }

  const studentLookup = new Map();
  for (const s of groupStudents) {
    const matricule = formatStudentMatricule(s);
    studentLookup.set(matricule.toUpperCase(), s);
    studentLookup.set(String(s.id), s);
    if (s.email) {
      studentLookup.set(String(s.email).trim().toLowerCase(), s);
    }
  }

  const seenStudentIds = new Set();
  const seenMatricules = new Set();
  const validRows = [];
  const errorRows = [];

  for (const rec of records) {
    const rawMatricule = (rec.raw.matricule || "").trim();
    const rawName = (rec.raw.name || "").trim();
    const rawStatus = (rec.raw.status || "").trim();

    if (!rawMatricule) {
      errorRows.push({
        rowNumber: rec.rowNumber,
        matricule: rawMatricule,
        name: rawName,
        status: rawStatus,
        reason: "Missing matricule.",
      });
      continue;
    }

    const normalizedKey = rawMatricule.toUpperCase();
    const emailKey = rawMatricule.toLowerCase();
    const matchedStudent =
      studentLookup.get(normalizedKey) || studentLookup.get(emailKey) || null;

    if (!matchedStudent) {
      errorRows.push({
        rowNumber: rec.rowNumber,
        matricule: rawMatricule,
        name: rawName,
        status: rawStatus,
        reason: `Matricule "${rawMatricule}" does not match any student in this session's group.`,
      });
      continue;
    }

    const canonicalMatricule = formatStudentMatricule(matchedStudent);

    if (
      seenStudentIds.has(matchedStudent.id) ||
      seenMatricules.has(normalizedKey)
    ) {
      errorRows.push({
        rowNumber: rec.rowNumber,
        matricule: rawMatricule,
        name: rawName || matchedStudent.name,
        status: rawStatus,
        reason: `Duplicate matricule "${rawMatricule}" in CSV.`,
      });
      continue;
    }

    const normalizedStatus = normalizeAttendanceStatus(rawStatus);
    if (!normalizedStatus) {
      errorRows.push({
        rowNumber: rec.rowNumber,
        matricule: rawMatricule,
        name: rawName || matchedStudent.name,
        status: rawStatus,
        reason: `Invalid status "${rawStatus}". Use PRESENT, ABSENT, P, or A.`,
      });
      continue;
    }

    seenStudentIds.add(matchedStudent.id);
    seenMatricules.add(normalizedKey);

    validRows.push({
      rowNumber: rec.rowNumber,
      studentId: matchedStudent.id,
      studentIdentifier: canonicalMatricule,
      studentName: rawName || matchedStudent.name,
      status: normalizedStatus,
    });
  }

  const unmatchedStudents = groupStudents
    .filter((s) => !seenStudentIds.has(s.id))
    .map((s) => ({
      studentId: s.id,
      matricule: formatStudentMatricule(s),
      name: s.name,
      email: s.email,
    }));

  return {
    missingColumns: [],
    validRows,
    errorRows,
    unmatchedStudents,
  };
}
