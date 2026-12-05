"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { generateWorkingTimeSlots } from "@/lib/timetable";

function extractQrToken(rawValue) {
  const trimmed = String(rawValue || "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("/attend/")) {
    const afterAttend = trimmed.split("/attend/").pop() || "";
    return afterAttend.split(/[?#]/)[0].replace(/\/+$/, "").trim().toUpperCase();
  }
  return trimmed.toUpperCase();
}

const DEFAULT_TIMETABLE_CONFIG = {
  department: "Computer Science",
  academicYear: "2025-2026",
  semester: "S1",
  workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  startTime: "08:00",
  endTime: "17:00",
  sessionDuration: 90,
  breakDuration: 10,
  lunchDuration: 60,
};

const STATUS_STYLES = {
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Validated: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Unjustified: "bg-slate-100 text-slate-700 border-slate-200",
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  ACCEPTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-red-50 text-red-700 border-red-200" };

const JUSTIFICATION_LABELS = {
  Unjustified: "Unjustified",
  PENDING: "Pending",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected" };

export default function StudentDashboardPage() {
  const locale = useLocale();
  const t = useTranslations("StudentDashboard");
  const [downloadingTimetablePdf, setDownloadingTimetablePdf] = useState(false);
  const [resources, setResources] = useState([]);
  const [loadingResources, setLoadingResources] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [timetableConfig, setTimetableConfig] = useState(DEFAULT_TIMETABLE_CONFIG);
  const [studentGroupName, setStudentGroupName] = useState("");

  const availableDays = useMemo(
    () =>
      Array.isArray(timetableConfig.workingDays) &&
      timetableConfig.workingDays.length > 0
        ? timetableConfig.workingDays
        : DEFAULT_TIMETABLE_CONFIG.workingDays,
    [timetableConfig.workingDays]
  );

  const calendarTimeSlots = useMemo(
    () =>
      generateWorkingTimeSlots(
        timetableConfig.startTime,
        timetableConfig.endTime,
        {
          sessionDuration: timetableConfig.sessionDuration,
          breakDuration: timetableConfig.breakDuration,
          lunchDuration: timetableConfig.lunchDuration,
        }
      ).map((s) => s.time),
    [
      timetableConfig.startTime,
      timetableConfig.endTime,
      timetableConfig.sessionDuration,
      timetableConfig.breakDuration,
      timetableConfig.lunchDuration,
    ]
  );
  const [absenceData, setAbsenceData] = useState({
    totalSessions: 0,
    presentCount: 0,
    absentCount: 0,
    absenceLimit: 6,
    absences: [] });
  const [loadingAbsences, setLoadingAbsences] = useState(true);
  const [expandedAbsenceId, setExpandedAbsenceId] = useState(null);
  const [justificationFiles, setJustificationFiles] = useState({});
  const [justificationComments, setJustificationComments] = useState({});
  const [submittingId, setSubmittingId] = useState(null);
  const [manualCode, setManualCode] = useState("");
  const [submittingCode, setSubmittingCode] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const codeInputRef = useRef(null);
  const scanLockRef = useRef(false);

  const loadAbsences = async (email) => {
    const res = await fetch(
      `/api/absences/student?email=${encodeURIComponent(email)}`,
      {
        headers: {
        } }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to load attendance summary.");
    }
    return data;
  };

  useEffect(() => {
    let active = true;
    const email = localStorage.getItem("pui_email") || "student@pui.edu";

    fetch(`/api/resources?role=STUDENT&email=${encodeURIComponent(email)}`, {
      headers: {
      } })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load course materials.");
        }
        setResources(data.resources || []);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load course materials.");
      })
      .finally(() => {
        if (active) setLoadingResources(false);
      });

    loadAbsences(email)
      .then((data) => {
        if (active) setAbsenceData(data);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load attendance.");
      })
      .finally(() => {
        if (active) setLoadingAbsences(false);
      });

    Promise.all([
      fetch("/api/sessions?mode=NORMAL", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : []
      ),
      fetch("/api/config", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/auth/me", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([sessionData, cfgData, meData]) => {
        if (!active) return;
        if (Array.isArray(sessionData)) setSessions(sessionData);
        if (cfgData) {
          setTimetableConfig({
            ...DEFAULT_TIMETABLE_CONFIG,
            ...cfgData,
            workingDays:
              Array.isArray(cfgData.workingDays) && cfgData.workingDays.length > 0
                ? cfgData.workingDays
                : DEFAULT_TIMETABLE_CONFIG.workingDays,
          });
        }
        if (meData?.user?.group?.name) {
          setStudentGroupName(meData.user.group.name);
        }
      })
      .catch(() => {
        if (active) toast.error("Unable to load group timetable.");
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDownloadTimetablePdf = async () => {
    setDownloadingTimetablePdf(true);
    try {
      const res = await fetch(
        `/api/timetable/export?locale=${encodeURIComponent(locale)}&mode=NORMAL`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to export timetable PDF.");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/i.exec(disposition);
      const filename = match?.[1] || "my-timetable.pdf";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Timetable PDF downloaded.");
    } catch (err) {
      toast.error(err.message || "Failed to export timetable PDF.");
    } finally {
      setDownloadingTimetablePdf(false);
    }
  };

  const submitAttendanceCode = async (rawValue) => {
    const token = extractQrToken(rawValue);
    if (!token) {
      toast.error("Please enter or scan a session code.");
      return false;
    }

    setSubmittingCode(true);
    try {
      const res = await fetch("/api/attendance/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to verify QR code.");
      }

      if (data.alreadyRecorded) {
        toast.success(
          `Attendance already recorded${data.moduleName ? `: ${data.moduleName}` : "."}`
        );
      } else {
        toast.success(
          `Attendance recorded${data.moduleName ? `: ${data.moduleName}` : "."}`
        );
      }

      setManualCode("");
      const email = localStorage.getItem("pui_email") || "student@pui.edu";
      const updated = await loadAbsences(email);
      setAbsenceData(updated);
      return true;
    } catch (err) {
      toast.error(err.message || "Unable to record attendance.");
      return false;
    } finally {
      setSubmittingCode(false);
    }
  };

  useEffect(() => {
    if (!scannerOpen) return;

    let cancelled = false;
    let html5QrCode = null;
    scanLockRef.current = false;

    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        html5QrCode = new Html5Qrcode("student-qr-reader");
        await html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            if (scanLockRef.current || cancelled) return;
            scanLockRef.current = true;
            try {
              await html5QrCode?.stop();
              html5QrCode?.clear();
            } catch {
              // ignore cleanup errors
            }
            setScannerOpen(false);
            await submitAttendanceCode(decodedText);
          },
          () => {}
        );
      } catch {
        if (!cancelled) {
          setScannerOpen(false);
          toast.error("Camera unavailable (HTTPS required on network IPs). Enter the code below.");
          codeInputRef.current?.focus();
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      if (html5QrCode) {
        html5QrCode
          .stop()
          .then(() => html5QrCode.clear())
          .catch(() => {});
      }
    };
  }, [scannerOpen]);

  const handleScanQr = () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      toast.error("Camera access requires HTTPS. Enter the session code below.");
      codeInputRef.current?.focus();
      return;
    }
    setScannerOpen(true);
  };

  const handleManualCodeSubmit = async (e) => {
    e.preventDefault();
    await submitAttendanceCode(manualCode);
  };

  const handleDownload = async (resource) => {
    try {
      const email = localStorage.getItem("pui_email") || "student@pui.edu";
      const res = await fetch(
        `/api/resources/${resource.id}/download?role=STUDENT&email=${encodeURIComponent(email)}`,
        {
          headers: {
          } }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Download failed (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = resource.fileName || `${resource.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${resource.fileName || resource.title}`);
    } catch (err) {
      toast.error(err.message || "Download denied.");
    }
  };

  const handleSubmitJustification = async (e, absenceId) => {
    e.preventDefault();
    const file = justificationFiles[absenceId];
    const comment = justificationComments[absenceId] || "";
    if (!file && !comment.trim()) {
      toast.error("Please attach a document or enter a comment.");
      return;
    }

    setSubmittingId(absenceId);
    try {
      const email = localStorage.getItem("pui_email") || "student@pui.edu";
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (comment.trim()) formData.append("comment", comment.trim());

      const res = await fetch(`/api/absences/${absenceId}/justification`, {
        method: "POST",
        headers: {
        },
        body: formData });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit justification.");
      }
      toast.success("Justification submitted for review.");
      const updated = await loadAbsences(email);
      setAbsenceData(updated);
    } catch (err) {
      toast.error(err.message || "Submission failed.");
    } finally {
      setSubmittingId(null);
    }
  };

  const { totalSessions, presentCount, absentCount, absenceLimit, absences } =
    absenceData;
  const presencePct =
    totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 100;
  const barColor =
    absentCount >= 5
      ? "bg-red-600"
      : presencePct > 80
        ? "bg-emerald-500"
        : "bg-amber-500";
  const metricTextColor =
    absentCount >= 5
      ? "text-red-700"
      : presencePct > 80
        ? "text-emerald-700"
        : "text-amber-700";

  return (
    <div className="space-y-8">
      {/* Header + Mobile-first QR Scanner CTA */}
      <div className="flex flex-col gap-4 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-600 to-blue-700 p-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-blue-50">
            {t("badge")}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            {t("subtitle")}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:min-w-[260px]">
          <button
            id="attendance"
            type="button"
            onClick={handleScanQr}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-md transition hover:bg-blue-50 active:scale-[0.99]"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z" />
            </svg>
            {t("scanQr")}
          </button>

          <form onSubmit={handleManualCodeSubmit} className="flex items-center gap-2">
            <input
              ref={codeInputRef}
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Code (e.g. 75C4B9)"
              aria-label="Session attendance code"
              className="w-full rounded-xl border border-white/25 bg-white/15 px-3 py-2 text-sm font-mono font-semibold uppercase tracking-wider text-white placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-blue-100/80 focus:border-white focus:bg-white/20 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submittingCode || !manualCode.trim()}
              className="shrink-0 cursor-pointer rounded-xl bg-blue-950/60 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-blue-950/80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingCode ? "..." : "Submit"}
            </button>
          </form>
        </div>
      </div>

      {scannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Scan Session QR Code
              </h2>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div
              id="student-qr-reader"
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950"
            />
            <p className="mt-3 text-center text-xs text-slate-500">
              Point your camera at the teacher&apos;s QR code to mark yourself present.
            </p>
          </div>
        </div>
      )}

      {/* Presence Metric Progress Bar & Absence Alerts */}
      <section className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t("attendanceOverview")}
              </h2>
              <p className="text-sm text-slate-500">
                Presences: {presentCount} / {totalSessions} sessions ({presencePct}%) ·{" "}
                <span className="font-medium text-slate-700">
                  {absentCount} {absentCount === 1 ? "absence" : "absences"}
                </span>
              </p>
            </div>
            <span className={`text-sm font-bold ${metricTextColor}`}>
              {absentCount >= 5
                ? t("criticalThreshold")
                : presencePct > 80
                  ? t("goodStanding")
                  : t("attendanceWarning")}
            </span>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${Math.min(100, Math.max(0, presencePct))}%` }}
            />
          </div>
        </div>

        {absentCount >= 5 && (
          <div className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900 shadow-sm">
            <svg
              className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
              />
            </svg>
            <div>
              <h3 className="text-sm font-bold text-red-800">
                {absentCount >= (absenceLimit || 6)
                  ? `Exclusion Threshold Reached (${absentCount}/${absenceLimit || 6} Absences)`
                  : `Warning: High Absence Count (${absentCount}/${absenceLimit || 6})`}
              </h3>
              <p className="mt-0.5 text-sm text-red-700">
                {absentCount >= (absenceLimit || 6)
                  ? "You have reached the maximum allowed absences. An official exclusion request has been escalated to the Rectorate (N3)."
                  : "You have 5 recorded absences. Reaching 6 absences will automatically trigger an exclusion request to the Rectorate."}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Absence List & Justification Submission */}
      <section
        id="absences"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {t("myAbsences")}
          </h2>
          <p className="text-sm text-slate-500">
            {t("absencesHint")}
          </p>
        </div>

        {loadingAbsences ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading absence records...
          </div>
        ) : absences.length === 0 ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center text-sm font-medium text-emerald-800">
            {t("noAbsences")}
          </div>
        ) : (
          <div className="space-y-3">
            {absences.map((item) => {
              const isOpen = expandedAbsenceId === item.id;
              const statusKey = item.justificationStatus || "Unjustified";
              const statusLabel = JUSTIFICATION_LABELS[statusKey] || statusKey;
              const canJustify =
                !item.isExpired &&
                (statusKey === "Unjustified" || statusKey === "REJECTED");

              return (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white transition"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedAbsenceId(isOpen ? null : item.id)
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-start hover:bg-slate-50"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-slate-900">
                        {item.moduleName}
                      </span>
                      <span className="text-sm text-slate-500">
                        {new Date(item.date).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_STYLES[statusKey] || STATUS_STYLES.Unjustified
                        }`}
                      >
                        {statusLabel}
                      </span>
                      <svg
                        className={`h-4 w-4 text-slate-400 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={2}
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m19.5 8.25-7.5 7.5-7.5-7.5"
                        />
                      </svg>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-slate-100 bg-slate-50/70 px-5 py-4">
                      <div className="grid gap-3 text-sm sm:grid-cols-3">
                        <div>
                          <span className="text-xs font-medium text-slate-500">
                            Teacher
                          </span>
                          <p className="font-medium text-slate-800">
                            {item.teacherName}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs font-medium text-slate-500">
                            Room
                          </span>
                          <p className="font-medium text-slate-800">
                            {item.roomCode}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs font-medium text-slate-500">
                            Justification Window
                          </span>
                          <p
                            className={`font-semibold ${
                              item.isExpired
                                ? "text-red-600"
                                : "text-blue-700"
                            }`}
                          >
                            {item.deadlineLabel}
                          </p>
                        </div>
                      </div>

                      {item.justification?.comment && (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                          <span className="text-xs font-semibold text-slate-500">
                            Submitted Comment:
                          </span>
                          <p className="mt-1 text-slate-700">
                            {item.justification.comment}
                          </p>
                        </div>
                      )}

                      {item.justification?.decisionReason && (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                          <span className="text-xs font-semibold">
                            Decision Reason:
                          </span>
                          <p className="mt-1">
                            {item.justification.decisionReason}
                          </p>
                        </div>
                      )}

                      {canJustify && (
                        <form
                          onSubmit={(e) =>
                            handleSubmitJustification(e, item.id)
                          }
                          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                        >
                          <p className="text-sm font-semibold text-slate-900">
                            Submit Justification
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-600">
                                Supporting Document (PDF / Image)
                              </label>
                              <input
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg,.webp"
                                onChange={(e) =>
                                  setJustificationFiles((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.files?.[0] || null }))
                                }
                                className="block w-full text-xs text-slate-600 file:me-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-600">
                                Comment / Explanation
                              </label>
                              <input
                                type="text"
                                placeholder="e.g., Medical certificate attached"
                                value={justificationComments[item.id] || ""}
                                onChange={(e) =>
                                  setJustificationComments((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value }))
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={submittingId === item.id}
                              className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
                            >
                              {submittingId === item.id
                                ? "Submitting..."
                                : "Submit Justification"}
                            </button>
                          </div>
                        </form>
                      )}

                      {item.isExpired && statusKey === "Unjustified" && (
                        <p className="text-xs font-medium text-red-600">
                          The 3-working-day deadline has passed. Submissions are closed for this absence.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Read-only Timetable View (N1 Calendar Grid / Squares) */}
      <section
        id="timetable"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {t("timetableTitle")}
              {studentGroupName ? ` · ${studentGroupName}` : ""}
            </h2>
            <p className="text-sm text-slate-500">
              {t("timetableSubtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTimetablePdf}
            disabled={loadingSessions || downloadingTimetablePdf}
            className="no-print inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            <span>
              {downloadingTimetablePdf ? t("exportingPdf") : t("downloadPdf")}
            </span>
          </button>
        </div>

        {loadingSessions ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading group timetable...
          </div>
        ) : (
          <div className="overflow-x-auto bg-white">
            <div id="timetable-export" className="min-w-[820px] bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {studentGroupName || timetableConfig.department} — Weekly Timetable
                  </h3>
                  <p className="text-xs text-slate-500">
                    Academic Year {timetableConfig.academicYear} · Semester {timetableConfig.semester}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-blue-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> CM
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> TD
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-purple-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> TP
                  </span>
                </div>
              </div>

              <div
                className="grid overflow-hidden rounded-xl border border-slate-200"
                style={{
                  gridTemplateColumns: `115px repeat(${availableDays.length}, minmax(140px, 1fr))`,
                }}
              >
                {/* Header Row */}
                <div className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Time
                </div>
                {availableDays.map((dayName) => (
                  <div
                    key={dayName}
                    className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-slate-700 last:border-e-0"
                  >
                    {dayName}
                  </div>
                ))}

                {/* Time Slot Rows */}
                {calendarTimeSlots.map((slot) => (
                  <div key={slot} className="contents">
                    <div
                      dir="ltr"
                      className="flex items-center justify-center border-b border-e border-slate-200 bg-slate-50/60 px-2 py-4 text-center font-mono text-xs font-semibold text-slate-600"
                    >
                      {slot}
                    </div>
                    {availableDays.map((dayName) => {
                      const cellSessions = sessions.filter(
                        (s) => s.day === dayName && s.time === slot
                      );
                      return (
                        <div
                          key={`${dayName}-${slot}`}
                          className="min-h-[96px] space-y-2 border-b border-e border-slate-200 bg-white p-2 last:border-e-0"
                        >
                          {cellSessions.map((session) => {
                            const isCancelled =
                              session.status === "CANCELLED" ||
                              session.status === "TEACHER_ABSENT";
                            const cardColors = isCancelled
                              ? "border-red-200 bg-red-50 text-red-900 opacity-80"
                              : session.type === "CM"
                                ? "border-blue-200 bg-blue-50 text-blue-900"
                                : session.type === "TD"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                                  : "border-purple-200 bg-purple-50 text-purple-900";

                            const statusDot =
                              session.status === "PUBLISHED"
                                ? "bg-emerald-500"
                                : isCancelled
                                  ? "bg-red-500"
                                  : "bg-amber-400";

                            return (
                              <div
                                key={session.id}
                                className={`w-full rounded-xl border p-2.5 text-start shadow-2xs ${cardColors}`}
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <span className="line-clamp-1 text-xs font-bold">
                                    {session.module?.name || `Module #${session.moduleId}`}
                                  </span>
                                  <span
                                    title={session.status}
                                    className={`mt-1 h-2 w-2 shrink-0 rounded-full ${statusDot}`}
                                  />
                                </div>
                                <p className="mt-1 text-[11px] font-semibold opacity-90">
                                  {session.type} · {session.group?.name || "Promotion"}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] opacity-80">
                                  {session.room?.code || "Unassigned"} ·{" "}
                                  {session.teacher?.name || "TBA"}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Course Materials Section */}
      <section
        id="resources"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {t("materialsTitle")}
          </h2>
          <p className="text-sm text-slate-500">
            {t("materialsSubtitle")}
          </p>
        </div>

        {loadingResources ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading course materials...
          </div>
        ) : resources.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            {t("noMaterials")}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {resources.map((resource) => (
              <div
                key={resource.id}
                className="flex flex-col gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                    </svg>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{resource.title}</p>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                        v{resource.version}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {resource.type}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {resource.module?.name} · {resource.fileName} ·{" "}
                      {Math.max(1, Math.round((resource.fileSize || 0) / 1024))} KB
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownload(resource)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 sm:w-auto"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                  </svg>
                  {t("download")}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
