"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import toast from "react-hot-toast";
import {
  ACADEMIC_DAYS,
  classifySession,
  getDayIndex,
  getNowInAlgiers,
  parseSessionTimeRange,
} from "@/lib/sessionTime";

function getSessionStartMinutes(timeStr) {
  return parseSessionTimeRange(timeStr).startMinutes ?? 9999;
}

function formatClockMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function TeacherAttendanceContent() {
  const searchParams = useSearchParams();
  const initialSessionId = searchParams.get("sessionId");

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [activeSession, setActiveSession] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attendanceStatus, setAttendanceStatus] = useState("CLOSED");
  const [autoClosed, setAutoClosed] = useState(false);
  const [liveStudents, setLiveStudents] = useState([]);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [absentSessionWarning, setAbsentSessionWarning] = useState(null);

  // Demo Clock state
  const [demoClockEnabled, setDemoClockEnabled] = useState(false);
  const [currentNow, setCurrentNow] = useState(() => getNowInAlgiers());
  const [simDay, setSimDay] = useState("Sunday");
  const [simTime, setSimTime] = useState("08:15");
  const [isSavingClock, setIsSavingClock] = useState(false);

  const fetchLiveAttendance = useCallback(async (sessionId) => {
    try {
      const res = await fetch(`/api/attendance/live?sessionId=${sessionId}`);
      if (!res.ok) return;
      const data = await res.json();
      setLiveStudents(data.students || []);
      if (data.attendanceSession) {
        setAttendanceStatus(data.attendanceSession.status);
        setAutoClosed(Boolean(data.attendanceSession.autoClosed));
      }
    } catch {
      // Ignore transient polling errors
    }
  }, []);

  const generateQrForSession = useCallback(
    async (sessionObj, isAutoRefresh = false) => {
      if (!sessionObj) return;
      if (sessionObj.status === "TEACHER_ABSENT") {
        setActiveSession(null);
        setAbsentSessionWarning(sessionObj);
        toast.error(
          "This session has been marked as absent because you are more than 15 minutes late."
        );
        return;
      }
      setAbsentSessionWarning(null);
      setIsGeneratingQr(true);
      try {
        const res = await fetch("/api/attendance/generate-qr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: sessionObj.id }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate QR code.");
        }

        const remainingSeconds = data.expiresAt
          ? Math.max(
              1,
              Math.round((new Date(data.expiresAt).getTime() - Date.now()) / 1000)
            )
          : 20;

        setActiveSession(sessionObj);
        setQrToken(data.token);
        setQrUrl(data.qrUrl);
        setAttendanceStatus(data.status || "OPEN");
        setAutoClosed(false);
        setSecondsLeft(remainingSeconds);

        if (!isAutoRefresh) {
          toast.success("Attendance QR generated (valid for 20 seconds).");
        }
        await fetchLiveAttendance(sessionObj.id);
      } catch (err) {
        toast.error(err.message || "Unable to generate QR code.");
      } finally {
        setIsGeneratingQr(false);
      }
    },
    [fetchLiveAttendance]
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/sessions", { headers: { "x-user-role": "TEACHER" } }).then((r) =>
        r.json()
      ),
      fetch("/api/demo-clock")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([data, clockData]) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setSessions(list);

        if (clockData) {
          setDemoClockEnabled(Boolean(clockData.enabled));
          if (clockData.now) {
            setCurrentNow(clockData.now);
          }
          if (clockData.day) {
            setSimDay(clockData.day);
          } else if (
            clockData.now?.dayName &&
            ACADEMIC_DAYS.includes(clockData.now.dayName)
          ) {
            setSimDay(clockData.now.dayName);
          }
          if (clockData.time) {
            setSimTime(clockData.time);
          } else if (typeof clockData.now?.minutes === "number") {
            setSimTime(formatClockMinutes(clockData.now.minutes));
          }
        }

        if (initialSessionId) {
          const found = list.find((s) => String(s.id) === String(initialSessionId));
          if (found) {
            generateQrForSession(found);
          }
        }
      })
      .catch(() => {
        if (active) toast.error("Unable to load sessions.");
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, [initialSessionId, generateQrForSession]);

  const handleSetDemoClock = async (e) => {
    e.preventDefault();
    setIsSavingClock(true);
    try {
      const res = await fetch("/api/demo-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: simDay, time: simTime }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to set simulated time.");
      }
      if (data.now) setCurrentNow(data.now);
      toast.success(`Demo clock set to ${simDay} ${simTime} (Algiers).`);
      window.location.reload();
    } catch (err) {
      toast.error(err.message || "Unable to update demo clock.");
    } finally {
      setIsSavingClock(false);
    }
  };

  const handleResetDemoClock = async () => {
    setIsSavingClock(true);
    try {
      const res = await fetch("/api/demo-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to reset demo clock.");
      }
      if (data.now) setCurrentNow(data.now);
      toast.success("Demo clock reset to real Algiers time.");
      window.location.reload();
    } catch (err) {
      toast.error(err.message || "Unable to reset demo clock.");
    } finally {
      setIsSavingClock(false);
    }
  };

  // 20-second countdown timer + auto-regenerate at 0
  useEffect(() => {
    if (!activeSession || attendanceStatus !== "OPEN") return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          generateQrForSession(activeSession, true);
          return 20;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activeSession, attendanceStatus, generateQrForSession]);

  // Poll live attendance every 3 seconds
  useEffect(() => {
    if (!activeSession) return;

    const poller = setInterval(() => {
      fetchLiveAttendance(activeSession.id);
    }, 3000);

    return () => clearInterval(poller);
  }, [activeSession, fetchLiveAttendance]);

  const handleToggleStudentStatus = async (student) => {
    if (!activeSession) return;
    const nextStatus = student.status === "PRESENT" ? "ABSENT" : "PRESENT";

    try {
      const res = await fetch("/api/attendance/record", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: student.id,
          sessionId: activeSession.id,
          status: nextStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update attendance.");
      }

      await fetchLiveAttendance(activeSession.id);
      toast.success(`${student.name} marked ${nextStatus}.`);
    } catch (err) {
      toast.error(err.message || "Unable to update attendance.");
    }
  };

  const handleCloseAttendance = async () => {
    if (!activeSession) return;
    setIsClosing(true);

    try {
      const res = await fetch("/api/attendance/close", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: activeSession.id }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to close attendance session.");
      }

      setAttendanceStatus("CLOSED");
      setSecondsLeft(0);
      toast.success(data.message || "Attendance validated and closed.");
      await fetchLiveAttendance(activeSession.id);
    } catch (err) {
      toast.error(err.message || "Unable to close attendance session.");
    } finally {
      setIsClosing(false);
    }
  };

  const presentCount = liveStudents.filter((s) => s.status === "PRESENT").length;
  const absentCount = liveStudents.length - presentCount;

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const escapeCsvCell = (value) => {
    const str = String(value ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const exportToCSV = () => {
    if (!activeSession || liveStudents.length === 0) return;

    const header = ["Student Name", "Email", "Status", "Mode"];
    const rows = liveStudents.map((s) => [
      s.name || "",
      s.email || "",
      s.status === "PRESENT" ? "Present" : "Absent",
      s.mode || "Manual",
    ]);

    const csvContent = [header, ...rows]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\r\n");

    const moduleName = (
      activeSession.module?.name || `Session_${activeSession.id}`
    )
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `Attendance_${moduleName}_${dateStr}.csv`;

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${fileName}`);
  };

  const handleDownloadPdf = () => {
    if (liveStudents.length === 0) return;
    window.print();
  };

  const activeSessions = sessions
    .filter((s) => s.status !== "CANCELLED" && s.status !== "UNASSIGNED")
    .sort((a, b) => {
      const dayDiff = getDayIndex(a.day) - getDayIndex(b.day);
      if (dayDiff !== 0) return dayDiff;
      return getSessionStartMinutes(a.time) - getSessionStartMinutes(b.time);
    });

  const classifiedSessions = activeSessions.map((session) => ({
    session,
    classification: classifySession(session, currentNow),
    dayIndex: getDayIndex(session.day),
  }));

  const sessionGroups = [
    {
      title: "In Progress Now",
      items: classifiedSessions.filter(
        ({ session, classification }) =>
          classification === "IN_PROGRESS" &&
          session.status !== "TEACHER_ABSENT"
      ),
    },
    {
      title: "Today (Upcoming)",
      items: classifiedSessions.filter(
        ({ session, classification, dayIndex }) =>
          classification === "UPCOMING_LATER" &&
          dayIndex === currentNow.weekdayIndex &&
          session.status !== "TEACHER_ABSENT"
      ),
    },
    {
      title: "Later This Week",
      items: classifiedSessions.filter(
        ({ session, classification, dayIndex }) =>
          classification === "UPCOMING_LATER" &&
          dayIndex !== currentNow.weekdayIndex &&
          session.status !== "TEACHER_ABSENT"
      ),
    },
    {
      title: "Earlier This Week / Ended",
      items: classifiedSessions.filter(
        ({ session, classification }) =>
          classification === "ENDED" ||
          classification === "EARLIER_THIS_WEEK" ||
          session.status === "TEACHER_ABSENT"
      ),
    },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Live Attendance (QR)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a scheduled session to generate a rotating 20-second QR code and monitor student check-ins in real time.
          </p>
        </div>
        {activeSession && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Present: {presentCount}
            </span>
            <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
              Absent: {absentCount}
            </span>
          </div>
        )}
      </div>

      {/* Demo Clock Widget (Visible when DEMO_CLOCK_ENABLED=true) */}
      {demoClockEnabled && (
        <section className="no-print rounded-2xl border border-amber-300 bg-amber-50/80 p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                  Demo Clock
                </span>
                <span className="text-xs font-semibold text-amber-900">
                  Current Algiers Time: {currentNow.dayName}{" "}
                  {formatClockMinutes(currentNow.minutes)}
                  {currentNow.isSimulated ? " (Simulated)" : " (Live)"}
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-800">
                Simulate any academic day and time to test live QR attendance during demos.
              </p>
            </div>

            <form
              onSubmit={handleSetDemoClock}
              className="flex flex-wrap items-center gap-2"
            >
              <select
                value={simDay}
                onChange={(e) => setSimDay(e.target.value)}
                className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
              >
                {ACADEMIC_DAYS.map((dayName) => (
                  <option key={dayName} value={dayName}>
                    {dayName}
                  </option>
                ))}
              </select>
              <input
                type="time"
                required
                value={simTime}
                onChange={(e) => setSimTime(e.target.value)}
                className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSavingClock}
                className="cursor-pointer rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
              >
                {isSavingClock ? "Saving..." : "Set Simulated Time"}
              </button>
              {currentNow.isSimulated && (
                <button
                  type="button"
                  disabled={isSavingClock}
                  onClick={handleResetDemoClock}
                  className="cursor-pointer rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
                >
                  Reset
                </button>
              )}
            </form>
          </div>
        </section>
      )}

      {/* Session Picker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Select Session to Take Attendance
        </h2>
        {loadingSessions ? (
          <div className="flex items-center gap-3 py-6 text-sm text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading sessions...
          </div>
        ) : activeSessions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No active scheduled sessions available.
          </p>
        ) : (
          <div className="mt-5 space-y-6">
            {sessionGroups.map((group) => (
              <div key={group.title}>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                  {group.title} ({group.items.length})
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map(({ session, classification, dayIndex }) => {
                    const isSelected = activeSession?.id === session.id;
                    const isTeacherAbsent = session.status === "TEACHER_ABSENT";
                    const canTakeAttendance =
                      classification === "IN_PROGRESS" && !isTeacherAbsent;

                    let badgeText = "Upcoming";
                    let badgeStyles = "bg-blue-100 text-blue-700";
                    let disabledLabel = `Starts on ${session.day || "Scheduled Day"}`;

                    if (isTeacherAbsent) {
                      badgeText = "TEACHER_ABSENT";
                      badgeStyles = "bg-red-100 text-red-700";
                      disabledLabel = "Marked Absent";
                    } else if (classification === "IN_PROGRESS") {
                      badgeText = "In Progress";
                      badgeStyles = "bg-emerald-100 text-emerald-700";
                    } else if (classification === "UPCOMING_LATER") {
                      if (dayIndex === currentNow.weekdayIndex) {
                        badgeText = "Today (Upcoming)";
                        disabledLabel = `Starts at ${parseSessionTimeRange(session.time).startTime || session.time}`;
                      } else {
                        badgeText = "Later This Week";
                        disabledLabel = `Starts on ${session.day}`;
                      }
                    } else if (classification === "ENDED") {
                      badgeText = "Ended";
                      badgeStyles = "bg-slate-200 text-slate-600";
                      disabledLabel = "Session Ended";
                    } else {
                      badgeText = "Earlier This Week";
                      badgeStyles = "bg-slate-200 text-slate-600";
                      disabledLabel = "Earlier This Week";
                    }

                    return (
                      <div
                        key={session.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                          isSelected
                            ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {session.module?.name || `Module #${session.moduleId}`}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyles}`}
                            >
                              {badgeText}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {session.day || "—"} · {session.time || "—"} ·{" "}
                            {session.room?.code || "Unassigned"}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isGeneratingQr || !canTakeAttendance}
                          onClick={() => generateQrForSession(session)}
                          className={`mt-3 w-full rounded-lg px-3 py-2 text-xs font-semibold transition ${
                            canTakeAttendance
                              ? "cursor-pointer bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                              : "cursor-not-allowed bg-slate-100 text-slate-400"
                          }`}
                        >
                          {canTakeAttendance
                            ? isSelected
                              ? "Active QR Session"
                              : "Take Attendance"
                            : disabledLabel}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Teacher Absent Guard Banner */}
      {absentSessionWarning && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-5 text-red-900 shadow-sm">
          <h3 className="text-sm font-bold text-red-800">
            Session Locked — {absentSessionWarning.module?.name || "Class Session"}
          </h3>
          <p className="mt-1 text-sm text-red-700">
            This session has been marked as absent because you are more than 15 minutes late. Please contact the Department Head to regularize.
          </p>
        </div>
      )}

      {/* Active Live QR & Polling Attendance Section */}
      {activeSession && (
        <div id="attendance" className="space-y-6">
          <section className="no-print rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      attendanceStatus === "OPEN"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                    }`}
                  >
                    {attendanceStatus === "OPEN" ? "LIVE · OPEN" : "CLOSED"}
                  </span>
                  {attendanceStatus === "CLOSED" && autoClosed && (
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      Auto-closed (Time Expired)
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-500">
                    {activeSession.group?.name || "Promotion"} ·{" "}
                    {activeSession.room?.code || ""}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">
                  {activeSession.module?.name || `Session #${activeSession.id}`} — Attendance QR
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => generateQrForSession(activeSession)}
                  disabled={isGeneratingQr || attendanceStatus === "CLOSED"}
                  className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Refresh QR Now
                </button>
                <button
                  type="button"
                  onClick={handleCloseAttendance}
                  disabled={isClosing || attendanceStatus === "CLOSED"}
                  className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                >
                  {isClosing ? "Closing..." : "Validate and Close"}
                </button>
              </div>
            </div>

            {attendanceStatus === "OPEN" && qrUrl ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-6 text-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <QRCodeSVG value={qrUrl} size={210} />
                </div>
                <p className="mt-4 text-sm font-bold text-slate-900">
                  Token: <span className="font-mono text-blue-700">{qrToken}</span> · Auto-refreshes in{" "}
                  <span className="font-mono text-blue-700">{formatTimer(secondsLeft)}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Code auto-refreshes every 20 seconds for security.
                </p>
                <a
                  href={`/attend/${qrToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 text-xs font-medium text-blue-600 underline hover:text-blue-800"
                >
                  {qrUrl}
                </a>
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm font-medium text-slate-600">
                Attendance session is closed. Unscanned students have been marked ABSENT.
              </div>
            )}
          </section>

          {/* Live Student Attendance List (polled every 3s) */}
          <section
            id="attendance-export"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            {/* Print-only Attendance Sheet Header */}
            <div className="hidden border-b border-slate-200 px-6 py-4 print:block">
              <h2 className="text-xl font-bold text-slate-900">
                Attendance Sheet — {activeSession.module?.name || `Session #${activeSession.id}`}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Date &amp; Time: {new Date().toLocaleDateString()} ({activeSession.day || "—"} · {activeSession.time || "—"}) · Teacher:{" "}
                {activeSession.teacher?.name || "Faculty Member"}
              </p>
            </div>

            <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Live Student List ({liveStudents.length})
                </h3>
                <p className="no-print text-xs text-slate-500">
                  Auto-updates every 3 seconds when students scan the QR code.
                </p>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  Live Sync
                </span>
                <button
                  type="button"
                  disabled={liveStudents.length === 0}
                  onClick={exportToCSV}
                  className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Export to Excel
                </button>
                <button
                  type="button"
                  disabled={liveStudents.length === 0}
                  onClick={handleDownloadPdf}
                  className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Download PDF
                </button>
              </div>
            </div>

            {liveStudents.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No students found in this group.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3.5">Student</th>
                      <th className="px-6 py-3.5">Mode</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="no-print px-6 py-3.5 text-right">Manual Toggle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {liveStudents.map((student) => {
                      const isPresent = student.status === "PRESENT";
                      return (
                        <tr key={student.id} className="transition hover:bg-slate-50/70">
                          <td className="px-6 py-4">
                            <div className="font-semibold text-slate-900">{student.name}</div>
                            <div className="text-xs text-slate-500">{student.email}</div>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-xs font-medium text-slate-500">
                            {student.mode || "—"}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isPresent
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-red-200 bg-red-50 text-red-700"
                              }`}
                            >
                              {student.status}
                            </span>
                          </td>
                          <td className="no-print whitespace-nowrap px-6 py-4 text-right">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isPresent}
                              onClick={() => handleToggleStudentStatus(student)}
                              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 ${
                                isPresent ? "bg-emerald-500" : "bg-slate-300"
                              }`}
                            >
                              <span className="sr-only">
                                Toggle attendance for {student.name}
                              </span>
                              <span
                                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                                  isPresent ? "translate-x-7" : "translate-x-1"
                                }`}
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function TeacherAttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          Loading attendance workspace...
        </div>
      }
    >
      <TeacherAttendanceContent />
    </Suspense>
  );
}
