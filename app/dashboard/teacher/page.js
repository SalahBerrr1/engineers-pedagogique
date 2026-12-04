"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

const INITIAL_STUDENTS = [
  { id: 1, name: "Amina El Fassi", studentId: "ETU-2026-001", present: true },
  { id: 2, name: "Omar Benjelloun", studentId: "ETU-2026-002", present: true },
  { id: 3, name: "Lina Chraibi", studentId: "ETU-2026-003", present: false },
  { id: 4, name: "Mehdi Berrada", studentId: "ETU-2026-004", present: true },
  { id: 5, name: "Sara Ouazzani", studentId: "ETU-2026-005", present: false },
];

const SESSION_STATUS_STYLES = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  CANCELLED: "border-red-200 bg-red-50 text-red-700",
  UNASSIGNED: "border-slate-300 bg-slate-100 text-slate-700",
};

export default function TeacherDashboardPage() {
  const [students, setStudents] = useState(INITIAL_STUDENTS);
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);
  const [qrVisible, setQrVisible] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(30);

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

  useEffect(() => {
    if (!qrVisible) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [qrVisible]);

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

  const toggleAttendance = (id) => {
    setStudents((prev) =>
      prev.map((student) =>
        student.id === id ? { ...student, present: !student.present } : student
      )
    );
  };

  const handleGenerateQr = () => {
    setQrVisible(true);
    setSecondsLeft(30);
  };

  const presentCount = students.filter((s) => s.present).length;
  const absentCount = students.length - presentCount;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Teacher Portal · Schedule &amp; Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your upcoming sessions, declare absences for makeup scheduling, and track attendance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            Present: {presentCount}
          </span>
          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
            Absent: {absentCount}
          </span>
        </div>
      </div>

      {/* Teacher Schedule & Declare Absence (Workflow W4) */}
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
              Declaring an absence cancels the session and frees the room and group slot for makeup scheduling.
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
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {sessions.map((session) => {
                  const isCancelled = session.status === "CANCELLED";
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
                        <button
                          type="button"
                          onClick={() => handleDeclareAbsence(session.id)}
                          disabled={isCancelled || cancellingId === session.id}
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                            isCancelled
                              ? "cursor-not-allowed bg-slate-100 text-slate-400"
                              : "cursor-pointer bg-red-600 text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
                          }`}
                        >
                          {cancellingId === session.id
                            ? "Declaring..."
                            : isCancelled
                            ? "Cancelled"
                            : "Declare Absence"}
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

      {/* QR Code Section */}
      <section
        id="attendance"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Quick Check-In QR Code
            </h2>
            <p className="text-sm text-slate-500">
              Generate a temporary QR code for students to scan from their mobile portal.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateQr}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 3.75 9.375v-4.5ZM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 0 1-1.125-1.125v-4.5ZM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 13.5 9.375v-4.5Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 6.75h.75v.75h-.75v-.75ZM6.75 16.5h.75v.75h-.75v-.75ZM16.5 6.75h.75v.75h-.75v-.75ZM13.5 13.5h.75v.75h-.75v-.75ZM13.5 19.5h.75v.75h-.75v-.75ZM19.5 13.5h.75v.75h-.75v-.75ZM19.5 19.5h.75v.75h-.75v-.75ZM16.5 16.5h.75v.75h-.75v-.75Z" />
            </svg>
            Generate QR Code for Attendance
          </button>
        </div>

        {qrVisible && (
          <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/50 p-8 text-center">
            <div className="mb-4 flex h-36 w-36 items-center justify-center rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <svg className="h-24 w-24 text-slate-800" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 3.75 9.375v-4.5ZM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 0 1-1.125-1.125v-4.5ZM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 13.5 9.375v-4.5Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 13.5h3v3h-3v-3Zm3 3h3v3h-3v-3Zm-3 3h3v3h-3v-3Zm3-6h3v3h-3v-3Z" />
              </svg>
            </div>
            <p className="text-base font-semibold text-blue-900">
              QR Code Valid for 30 seconds
            </p>
            <p className="mt-1 text-sm text-blue-700">
              {secondsLeft > 0
                ? `Expires in ${secondsLeft}s — Ask students to scan now`
                : "QR code expired — Click Generate again to refresh"}
            </p>
          </div>
        )}
      </section>

      {/* Student Attendance Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Student Attendance List
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Student ID</th>
                <th className="px-6 py-3.5">Full Name</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Mark Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {students.map((student) => (
                <tr key={student.id} className="transition hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-6 py-4 font-mono text-xs font-medium text-slate-500">
                    {student.studentId}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 font-semibold text-slate-900">
                    {student.name}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        student.present
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {student.present ? "Present" : "Absent"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={student.present}
                      onClick={() => toggleAttendance(student.id)}
                      className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 ${
                        student.present ? "bg-emerald-500" : "bg-red-400"
                      }`}
                    >
                      <span className="sr-only">
                        Toggle attendance for {student.name}
                      </span>
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                          student.present ? "translate-x-7" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
