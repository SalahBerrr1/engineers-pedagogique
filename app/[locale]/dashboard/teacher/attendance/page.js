"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import toast from "react-hot-toast";
import { AttendanceExportButtons } from "@/components/AttendanceExportButtons";
import { TeacherCsvImportCard } from "@/components/TeacherCsvImportCard";
import { ReasonModal } from "@/components/ReasonModal";
import { ACADEMIC_DAYS, getNowInAlgiers } from "@/lib/sessionTime";
import { getSessionStatus } from "@/lib/sessionWindow";

function formatClockMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getTeacherHeaders() {
  if (typeof window === "undefined") {
    return { };
  }
  return {
  };
}

function TeacherAttendanceContent() {
  const searchParams = useSearchParams();
  const initialSessionId = searchParams.get("sessionId");
  const tImport = useTranslations("AttendanceImportExport");
  const tWin = useTranslations("TeacherAttendanceWindow");

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [activeSession, setActiveSession] = useState(null);
  const [selectedCsvSession, setSelectedCsvSession] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attendanceStatus, setAttendanceStatus] = useState("CLOSED");
  const [autoClosed, setAutoClosed] = useState(false);
  const [liveStudents, setLiveStudents] = useState([]);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [absentSessionWarning, setAbsentSessionWarning] = useState(null);

  // Clock & Demo Clock state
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

  const fetchTodaySessions = useCallback(async () => {
    const res = await fetch("/api/attendance/today", {
      headers: getTeacherHeaders() });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Unable to load today's sessions.");
    }
    const list = Array.isArray(data.sessions) ? data.sessions : [];
    setSessions(list);
    if (data.now) {
      setCurrentNow(data.now);
    }
    setActiveSession((prev) => {
      if (!prev) return prev;
      const updated = list.find((s) => s.id === prev.id);
      return updated || prev;
    });
    setSelectedCsvSession((prev) => {
      if (!prev) return prev;
      const updated = list.find((s) => s.id === prev.id);
      return updated || prev;
    });
    return list;
  }, []);

  const generateQrForSession = useCallback(
    async (sessionObj, isAutoRefresh = false) => {
      if (!sessionObj) return;
      setAbsentSessionWarning(null);
      setIsGeneratingQr(true);
      try {
        const res = await fetch("/api/attendance/generate-qr", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getTeacherHeaders() },
          body: JSON.stringify({ sessionId: sessionObj.id }) });

        const data = await res.json();
        if (!res.ok) {
          if (data.code === "SESSION_EXPIRED") {
            setAttendanceStatus("CLOSED");
            setActiveSession(null);
            setAbsentSessionWarning(sessionObj);
            fetchTodaySessions().catch(() => {});
          } else if (data.code === "SESSION_CLOSED") {
            setAttendanceStatus("CLOSED");
            fetchTodaySessions().catch(() => {});
          }
          const localizedError =
            data.code &&
            [
              "SESSION_NOT_OPEN_YET",
              "SESSION_EXPIRED",
              "SESSION_CLOSED",
              "FORBIDDEN_NOT_SESSION_OWNER",
            ].includes(data.code)
              ? tWin(`errors.${data.code}`)
              : data.error || "Failed to generate QR code.";
          throw new Error(localizedError);
        }

        const remainingSeconds = data.expiresAt
          ? Math.max(
              1,
              Math.round(
                (new Date(data.expiresAt).getTime() - Date.now()) / 1000
              )
            )
          : 20;

        const updatedSession = {
          ...sessionObj,
          qrOpened: true,
          computedStatus: data.computedStatus || "LIVE",
          window: data.window || sessionObj.window };

        setActiveSession(updatedSession);
        setSessions((prev) =>
          prev.map((s) => (s.id === sessionObj.id ? updatedSession : s))
        );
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
    [fetchLiveAttendance, fetchTodaySessions, tWin]
  );

  // Initial load: today's sessions + demo clock state
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      Promise.all([
        fetchTodaySessions(),
        fetch("/api/demo-clock")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ])
        .then(([list, clockData]) => {
          if (!active) return;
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
            const found = list.find(
              (s) => String(s.id) === String(initialSessionId)
            );
            if (found) {
              setSelectedCsvSession(found);
              if (found.window?.canGenerateQr) {
                generateQrForSession(found);
              }
            }
          }
        })
        .catch((err) => {
          if (active) toast.error(err.message || "Unable to load sessions.");
        })
        .finally(() => {
          if (active) setLoadingSessions(false);
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [initialSessionId, fetchTodaySessions, generateQrForSession]);

  // Poll today's sessions & refresh countdowns every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      fetchTodaySessions().catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchTodaySessions]);

  const handleSetDemoClock = async (e) => {
    e.preventDefault();
    setIsSavingClock(true);
    try {
      const res = await fetch("/api/demo-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: simDay, time: simTime }) });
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
        body: JSON.stringify({ reset: true }) });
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

  // Stop QR auto-refresh if session transitions to CLOSED or EXPIRED
  const activeSessionWin = activeSession
    ? getSessionStatus(activeSession, currentNow, Boolean(activeSession.qrOpened))
    : null;
  const activeSessionAllowsQr =
    activeSessionWin?.status === "OPEN" || activeSessionWin?.status === "LIVE";

  // 20-second countdown timer + auto-regenerate at 0 (stops when CLOSED or EXPIRED)
  useEffect(() => {
    if (!activeSession || attendanceStatus !== "OPEN" || !activeSessionAllowsQr) {
      return;
    }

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
  }, [
    activeSession,
    attendanceStatus,
    activeSessionAllowsQr,
    generateQrForSession,
  ]);

  // Poll live attendance every 3 seconds
  useEffect(() => {
    if (!activeSession) return;

    const poller = setInterval(() => {
      fetchLiveAttendance(activeSession.id);
    }, 3000);

    return () => clearInterval(poller);
  }, [activeSession, fetchLiveAttendance]);

  const [pendingRecordCorrection, setPendingRecordCorrection] = useState(null);

  const handleToggleStudentStatus = async (student, reason = "") => {
    if (!activeSession) return;
    const nextStatus = student.status === "PRESENT" ? "ABSENT" : "PRESENT";

    try {
      const res = await fetch("/api/attendance/record", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: activeSession.id,
          studentId: student.id,
          status: nextStatus,
          ...(reason ? { reason } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 400 && data?.code === "REASON_REQUIRED") {
        setPendingRecordCorrection({ student });
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Failed to update attendance.");
      }
      setPendingRecordCorrection(null);
      setLiveStudents((prev) =>
        prev.map((s) =>
          s.id === student.id ? { ...s, status: nextStatus, mode: "MANUAL" } : s
        )
      );
      toast.success(`${student.name} marked ${nextStatus}.`);
    } catch (err) {
      toast.error(err.message || "Update failed.");
    }
  };

  const handleCloseAttendance = async () => {
    if (!activeSession) return;
    setIsClosing(true);
    try {
      const res = await fetch("/api/attendance/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: activeSession.id }) });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to close attendance.");
      }
      setAttendanceStatus("CLOSED");
      setAutoClosed(false);
      toast.success(
        `Attendance closed. ${data.markedAbsentCount} unscanned student(s) marked ABSENT.`
      );
      await fetchLiveAttendance(activeSession.id);
    } catch (err) {
      toast.error(err.message || "Unable to close attendance.");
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

  const handleImportSaved = (sessionId, savedImport) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId ? { ...s, latestImport: savedImport } : s
      )
    );
    setActiveSession((prev) =>
      prev && prev.id === sessionId
        ? { ...prev, latestImport: savedImport }
        : prev
    );
    setSelectedCsvSession((prev) =>
      prev && prev.id === sessionId
        ? { ...prev, latestImport: savedImport }
        : prev
    );
  };

  const currentCsvSession = selectedCsvSession || activeSession;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Live Attendance (QR)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {tWin("todaySubtitle", { day: currentNow.dayName || "Today" })}
          </p>
        </div>
        {activeSession && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
              Present: {presentCount}
            </span>
            <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
              Absent: {absentCount}
            </span>
          </div>
        )}
      </div>

      {/* Demo Clock Widget (Visible when DEMO_CLOCK_ENABLED=true) */}
      {demoClockEnabled && (
        <section className="no-print rounded-2xl border border-amber-300 bg-amber-50/80 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                  Demo Clock
                </span>
                <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Current Algiers Time: {currentNow.dayName}{" "}
                  {formatClockMinutes(currentNow.minutes)}
                  {currentNow.isSimulated ? " (Simulated)" : " (Live)"}
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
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
                className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-700 dark:bg-slate-800 dark:text-white"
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
                className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-700 dark:bg-slate-800 dark:text-white"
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
                  className="cursor-pointer rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-800 dark:text-amber-200"
                >
                  Reset
                </button>
              )}
            </form>
          </div>
        </section>
      )}

      {/* Today's Sessions Picker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {tWin("todayTitle")} — {currentNow.dayName} (
              {formatClockMinutes(currentNow.minutes)})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tWin("autoRefreshHint")}
            </p>
          </div>
        </div>

        {loadingSessions ? (
          <div className="flex items-center gap-3 py-8 text-sm text-slate-500 dark:text-slate-400">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-slate-700 dark:bg-slate-800/50">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {tWin("emptyTitle")}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {tWin("emptySubtitle", { day: currentNow.dayName || "Today" })}
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((session) => {
              const win = getSessionStatus(
                session,
                currentNow,
                Boolean(session.qrOpened)
              );
              const status = win.status;
              const isSelected = activeSession?.id === session.id;
              const canTakeAttendance = status === "OPEN" || status === "LIVE";

              let badgeStyles =
                "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
              let buttonLabel = tWin("takeAttendance");
              let disabledTooltip = undefined;

              if (status === "OPEN") {
                badgeStyles =
                  "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300";
                buttonLabel = tWin("takeAttendance");
              } else if (status === "LIVE") {
                badgeStyles =
                  "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400/50 dark:bg-emerald-950/60 dark:text-emerald-300";
                buttonLabel = isSelected ? tWin("activeQr") : tWin("refreshQr");
              } else if (status === "UPCOMING") {
                badgeStyles =
                  "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
                buttonLabel = tWin("opensIn", {
                  minutes: win.minutesUntilOpen });
                disabledTooltip = tWin("tooltips.UPCOMING", {
                  opensAt: win.opensAt,
                  minutes: win.minutesUntilOpen });
              } else if (status === "EXPIRED") {
                badgeStyles =
                  "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300";
                buttonLabel = tWin("expiredButton");
                disabledTooltip = tWin("tooltips.EXPIRED", {
                  expiresAt: win.expiresAt });
              } else {
                // CLOSED
                badgeStyles =
                  "border border-slate-300 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400";
                buttonLabel = tWin("closedButton");
                disabledTooltip = tWin("tooltips.CLOSED", {
                  closesAt: win.closesAt });
              }

              return (
                <div
                  key={session.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20 dark:border-blue-500 dark:bg-blue-950/30"
                      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {session.module?.name || `Module #${session.moduleId}`}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyles}`}
                      >
                        {tWin(`status.${status}`)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {session.time || "—"} ·{" "}
                      {session.group?.name || "All Groups (CM)"} ·{" "}
                      {session.room?.code || "Unassigned"}
                    </p>
                    {win.opensAt && win.closesAt && (
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                        {tWin("windowInfo", {
                          opensAt: win.opensAt,
                          closesAt: win.closesAt })}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <span
                      className="flex-1"
                      title={!canTakeAttendance ? disabledTooltip : undefined}
                    >
                      <button
                        type="button"
                        disabled={isGeneratingQr || !canTakeAttendance}
                        onClick={() => {
                          setSelectedCsvSession(session);
                          generateQrForSession(session);
                        }}
                        className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition ${
                          canTakeAttendance
                            ? "cursor-pointer bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                            : "cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                        }`}
                      >
                        {buttonLabel}
                      </button>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedCsvSession(session)}
                      className="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                    >
                      {tImport("manageCsvButton")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Teacher CSV Import & Export Card */}
      {currentCsvSession && (
        <TeacherCsvImportCard
          session={currentCsvSession}
          initialLatestImport={currentCsvSession.latestImport || null}
          onImportSaved={handleImportSaved}
        />
      )}

      {/* Teacher Absent Guard Banner */}
      {absentSessionWarning && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-5 text-red-900 shadow-sm dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
            Session Locked —{" "}
            {absentSessionWarning.module?.name || "Class Session"}
          </h3>
          <p className="mt-1 text-sm text-red-700 dark:text-red-300">
            This session has been marked as absent because the 15-minute roll
            call window expired without opening QR. Please contact the
            Department Head to regularize.
          </p>
        </div>
      )}

      {/* Active Live QR & Polling Attendance Section */}
      {activeSession && (
        <div id="attendance" className="space-y-6">
          <section className="no-print rounded-2xl border border-blue-200 bg-white p-6 shadow-sm dark:border-blue-900/60 dark:bg-slate-900">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      attendanceStatus === "OPEN" && activeSessionAllowsQr
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {attendanceStatus === "OPEN" && activeSessionAllowsQr
                      ? "LIVE · OPEN"
                      : "CLOSED"}
                  </span>
                  {attendanceStatus === "CLOSED" && autoClosed && (
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      Auto-closed (Time Expired)
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {activeSession.day || "Today"} · {activeSession.time || "—"} ·{" "}
                    {activeSession.group?.name || "Promotion"} ·{" "}
                    {activeSession.room?.code || ""}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  {activeSession.module?.name || `Session #${activeSession.id}`}{" "}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    ({activeSession.time || "—"})
                  </span>{" "}
                  — Attendance QR
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => generateQrForSession(activeSession)}
                  disabled={
                    isGeneratingQr ||
                    attendanceStatus === "CLOSED" ||
                    !activeSessionAllowsQr
                  }
                  className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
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

            {attendanceStatus === "OPEN" && activeSessionAllowsQr && qrUrl ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-6 text-center dark:border-blue-800 dark:bg-blue-950/20">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <QRCodeSVG value={qrUrl} size={210} />
                </div>
                <p className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
                  Token:{" "}
                  <span className="font-mono text-blue-700 dark:text-blue-400">
                    {qrToken}
                  </span>{" "}
                  · Auto-refreshes in{" "}
                  <span className="font-mono text-blue-700 dark:text-blue-400">
                    {formatTimer(secondsLeft)}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Code auto-refreshes every 20 seconds for security.
                </p>
                <a
                  href={`/attend/${qrToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 text-xs font-medium text-blue-600 underline hover:text-blue-800 dark:text-blue-400"
                >
                  {qrUrl}
                </a>
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                Attendance session is closed. Unscanned students have been
                marked ABSENT.
              </div>
            )}
          </section>

          {/* Live Student Attendance List (polled every 3s) */}
          <section
            id="attendance-export"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Live Student List ({liveStudents.length})
                </h3>
                <p className="no-print text-xs text-slate-500 dark:text-slate-400">
                  Auto-updates every 3 seconds when students scan the QR code.
                </p>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  Live Sync
                </span>
                <AttendanceExportButtons
                  sessionId={activeSession.id}
                  hasImport={Boolean(activeSession.latestImport)}
                  compact
                />
              </div>
            </div>

            {liveStudents.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No students found in this group.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-start text-sm dark:divide-slate-800">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      <th className="px-6 py-3.5">Student</th>
                      <th className="px-6 py-3.5">Mode</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="no-print px-6 py-3.5 text-end">
                        Manual Toggle
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                    {liveStudents.map((student) => {
                      const isPresent = student.status === "PRESENT";
                      return (
                        <tr
                          key={student.id}
                          className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-6 py-4">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {student.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {student.email}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-xs font-medium text-slate-500 dark:text-slate-400">
                            {student.mode || "—"}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isPresent
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
                              }`}
                            >
                              {student.status}
                            </span>
                          </td>
                          <td className="no-print whitespace-nowrap px-6 py-4 text-end">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isPresent}
                              onClick={() => handleToggleStudentStatus(student)}
                              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 ${
                                isPresent
                                  ? "bg-emerald-500"
                                  : "bg-slate-300 dark:bg-slate-700"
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
      <ReasonModal
        open={Boolean(pendingRecordCorrection)}
        onCancel={() => setPendingRecordCorrection(null)}
        onConfirm={(enteredReason) => {
          if (pendingRecordCorrection?.student) {
            handleToggleStudentStatus(pendingRecordCorrection.student, enteredReason);
          }
        }}
      />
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
