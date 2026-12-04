"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import toast from "react-hot-toast";

const SESSION_STATUS_STYLES = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  CANCELLED: "border-red-200 bg-red-50 text-red-700",
  UNASSIGNED: "border-slate-300 bg-slate-100 text-slate-700",
};

export default function TeacherDashboardPage() {
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  // Active Live Attendance State
  const [activeSession, setActiveSession] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attendanceStatus, setAttendanceStatus] = useState("CLOSED");
  const [liveStudents, setLiveStudents] = useState([]);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions", {
        headers: { "x-user-role": "TEACHER" },
      });
      if (!res.ok) throw new Error("Failed to load sessions.");
      const data = await res.json();
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || "Unable to load teacher schedule.");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/sessions", {
      headers: { "x-user-role": "TEACHER" },
    })
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data)) {
          setSessions(data);
        }
      })
      .catch(() => {
        if (active) toast.error("Unable to load teacher schedule.");
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const fetchLiveAttendance = useCallback(async (sessionId) => {
    try {
      const res = await fetch(`/api/attendance/live?sessionId=${sessionId}`);
      if (!res.ok) return;
      const data = await res.json();
      setLiveStudents(data.students || []);
      if (data.attendanceSession) {
        setAttendanceStatus(data.attendanceSession.status);
      }
    } catch {
      // Ignore transient polling errors
    }
  }, []);

  const generateQrForSession = useCallback(
    async (sessionObj, isAutoRefresh = false) => {
      if (!sessionObj) return;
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
          ? Math.max(1, Math.round((new Date(data.expiresAt).getTime() - Date.now()) / 1000))
          : 20;

        setActiveSession(sessionObj);
        setQrToken(data.token);
        setQrUrl(data.qrUrl);
        setAttendanceStatus(data.status || "OPEN");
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

  const handleDeclareAbsence = async (sessionId) => {
    setCancellingId(sessionId);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to declare absence.");
      }

      toast.success(
        "Absence declared. The Department Head has been notified to schedule a makeup session."
      );
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to declare absence.");
    } finally {
      setCancellingId(null);
    }
  };

  const presentCount = liveStudents.filter((s) => s.status === "PRESENT").length;
  const absentCount = liveStudents.length - presentCount;

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Teacher Portal · Schedule &amp; Live Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Take live QR attendance, manually override statuses, or declare absences for makeup scheduling.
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

      {/* Teacher Schedule */}
      <section
        id="timetable"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              My Scheduled Sessions ({sessions.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click &quot;Take Attendance&quot; on any active session to launch the live QR check-in.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchSessions}
            className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            Refresh
          </button>
        </div>

        {loadingSessions ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading your schedule...
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No scheduled sessions found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Module</th>
                  <th className="px-6 py-3.5">Room</th>
                  <th className="px-6 py-3.5">Day</th>
                  <th className="px-6 py-3.5">Time</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {sessions.map((session) => {
                  const isCancelled = session.status === "CANCELLED";
                  const isUnassigned = session.status === "UNASSIGNED";
                  return (
                    <tr key={session.id} className="transition hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900">
                          {session.module?.name || `Module #${session.moduleId}`}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {session.type} · {session.group?.name || "All Groups / Promotion"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                        {session.room?.code || "Unassigned"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.day || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.time || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            SESSION_STATUS_STYLES[session.status] || SESSION_STATUS_STYLES.DRAFT
                          }`}
                        >
                          {session.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => generateQrForSession(session)}
                            disabled={isCancelled || isUnassigned || isGeneratingQr}
                            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                              isCancelled || isUnassigned
                                ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                : "cursor-pointer bg-blue-600 text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                            }`}
                          >
                            Take Attendance
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeclareAbsence(session.id)}
                            disabled={isCancelled || cancellingId === session.id}
                            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                              isCancelled
                                ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                : "cursor-pointer border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"
                            }`}
                          >
                            {cancellingId === session.id
                              ? "..."
                              : isCancelled
                              ? "Cancelled"
                              : "Declare Absence"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Live QR & Polling Attendance Section */}
      {activeSession && (
        <div id="attendance" className="space-y-6">
          <section className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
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
                  <span className="text-xs font-medium text-slate-500">
                    {activeSession.group?.name || "Promotion"} · {activeSession.room?.code || ""}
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
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Live Student List ({liveStudents.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-updates every 3 seconds when students scan the QR code.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live Sync
              </span>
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
                      <th className="px-6 py-3.5 text-right">Manual Toggle</th>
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
                          <td className="whitespace-nowrap px-6 py-4 text-right">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isPresent}
                              onClick={() => handleToggleStudentStatus(student)}
                              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 ${
                                isPresent ? "bg-emerald-500" : "bg-red-400"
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
