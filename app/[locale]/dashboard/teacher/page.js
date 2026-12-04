"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import toast from "react-hot-toast";

const SESSION_STATUS_STYLES = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  CANCELLED: "border-red-200 bg-red-50 text-red-700",
  TEACHER_ABSENT: "border-red-300 bg-red-100 text-red-800",
  UNASSIGNED: "border-slate-300 bg-slate-100 text-slate-700",
};

export default function TeacherDashboardPage() {
  const locale = useLocale();
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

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

    fetch("/api/sessions", { headers: { "x-user-role": "TEACHER" } })
      .then((r) => r.json())
      .then((sessionData) => {
        if (!active) return;
        if (Array.isArray(sessionData)) setSessions(sessionData);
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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Teacher Portal · My Schedule
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          View your assigned weekly classes, launch QR attendance for a session, or declare an absence for makeup scheduling.
        </p>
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
              Click &quot;Take Attendance&quot; on any active session to open the live QR check-in page.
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
                  const isTeacherAbsent = session.status === "TEACHER_ABSENT";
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
                          {isCancelled || isUnassigned || isTeacherAbsent ? (
                            <span
                              title={
                                isTeacherAbsent
                                  ? "Marked absent (> 15 min late). Contact N1 to regularize."
                                  : undefined
                              }
                              className="cursor-not-allowed rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-400"
                            >
                              Take Attendance
                            </span>
                          ) : (
                            <Link
                              href={`/${locale}/dashboard/teacher/attendance?sessionId=${session.id}`}
                              className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
                            >
                              Take Attendance
                            </Link>
                          )}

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
    </div>
  );
}
