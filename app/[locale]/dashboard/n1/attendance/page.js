"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { AttendanceExportButtons } from "@/components/AttendanceExportButtons";

export default function N1AttendancePage() {
  const tExport = useTranslations("AttendanceImportExport");
  const [justifications, setJustifications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectModalItem, setRejectModalItem] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [processingId, setProcessingId] = useState(null);

  const loadData = useCallback(async () => {
    const [justRes, alertRes, sessRes] = await Promise.all([
      fetch("/api/justifications?status=PENDING"),
      fetch("/api/absences/alerts"),
      fetch("/api/sessions", { headers: { "x-user-role": "N1" } }),
    ]);
    const [justData, alertData, sessData] = await Promise.all([
      justRes.json(),
      alertRes.json(),
      sessRes.json(),
    ]);
    if (!justRes.ok) {
      throw new Error(justData.error || "Failed to load pending justifications.");
    }
    if (!alertRes.ok) {
      throw new Error(alertData.error || "Failed to load absence alerts.");
    }
    return {
      justifications: Array.isArray(justData) ? justData : [],
      alerts: Array.isArray(alertData) ? alertData : [],
      sessions: sessRes.ok && Array.isArray(sessData) ? sessData : [],
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadData()
      .then((data) => {
        if (!active) return;
        setJustifications(data.justifications);
        setAlerts(data.alerts);
        setSessions(data.sessions);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load attendance data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadData]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const data = await loadData();
      setJustifications(data.justifications);
      setAlerts(data.alerts);
      setSessions(data.sessions);
    } catch (err) {
      toast.error(err.message || "Refresh failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (id, decision, reasonInput = "") => {
    const reason = reasonInput.trim();
    if (decision === "REJECTED" && !reason) {
      toast.error("Please provide a reason before rejecting.");
      return;
    }

    setProcessingId(id);
    try {
      const email = localStorage.getItem("pui_email") || "n1@pui.edu";
      const res = await fetch(`/api/justifications/${id}/decision`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "N1",
          "x-user-email": email,
        },
        body: JSON.stringify({
          decision,
          reason: decision === "REJECTED" ? reason : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update justification.");
      }
      toast.success(
        decision === "ACCEPTED"
          ? "Justification accepted and student notified."
          : "Justification rejected and student notified."
      );
      setRejectModalItem(null);
      setRejectReason("");
      const updated = await loadData();
      setJustifications(updated.justifications);
      setAlerts(updated.alerts);
    } catch (err) {
      toast.error(err.message || "Action failed.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-xs font-semibold text-blue-700">
            N1 Oversight · Attendance &amp; Justifications
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Attendance &amp; Justifications
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review pending absence justifications and monitor students approaching the exclusion threshold.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          Refresh Data
        </button>
      </div>

      {/* Pending Justifications Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Pending Absence Justifications
            </h2>
            <p className="text-sm text-slate-500">
              Inspect student documents and accept or reject with a mandatory reason.
            </p>
          </div>
          {justifications.length > 0 && (
            <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white">
              {justifications.length} Pending
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading pending justifications...
          </div>
        ) : justifications.length === 0 ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center text-sm font-medium text-emerald-800">
            All caught up! No pending absence justifications to review.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Module &amp; Absence Date</th>
                  <th className="px-4 py-3">Student Comment</th>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {justifications.map((item) => {
                  const student = item.attendanceRecord?.student;
                  const mod =
                    item.attendanceRecord?.attendanceSession?.session?.module;
                  const absenceDate = item.attendanceRecord?.scannedAt;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {student?.name || "Student"}
                        </div>
                        <div className="text-xs text-slate-500">
                          ID: #{student?.id ?? "—"}
                          {student?.email ? ` · ${student.email}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">
                          {mod?.name || "—"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {absenceDate
                            ? new Date(absenceDate).toLocaleDateString()
                            : "—"}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-sm text-slate-700">
                        {item.comment ? (
                          item.comment
                        ) : (
                          <span className="text-xs italic text-slate-400">
                            No comment provided
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {item.fileUrl ? (
                          <a
                            href={`/api/justifications/${item.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                          >
                            View {item.fileName || "File"}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No file uploaded
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={() => handleDecision(item.id, "ACCEPTED")}
                            className="cursor-pointer rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={() => {
                              setRejectModalItem(item);
                              setRejectReason("");
                            }}
                            className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                          >
                            Reject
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

      {/* Session Attendance Exports (Imported CSV & Platform QR) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {tExport("n1ExportsTitle")}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tExport("n1ExportsSubtitle")}
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500 dark:text-slate-400">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
            {tExport("noSessions")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{tExport("sessionCol")}</th>
                  <th className="px-4 py-3">{tExport("groupCol")}</th>
                  <th className="px-4 py-3">{tExport("teacherCol")}</th>
                  <th className="px-4 py-3">{tExport("scheduleCol")}</th>
                  <th className="px-4 py-3 text-right">{tExport("exportsCol")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {sessions
                  .filter((s) => s.status !== "UNASSIGNED")
                  .map((session) => (
                    <tr
                      key={session.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {session.module?.name || `Module #${session.moduleId}`}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {session.type} · #{session.id}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-slate-700 dark:text-slate-300">
                        {session.group?.name || "All Groups (CM)"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-slate-700 dark:text-slate-300">
                        {session.teacher?.name || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {session.day || "—"} · {session.time || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <AttendanceExportButtons
                          sessionId={session.id}
                          hasImport={Boolean(session.latestImport)}
                          compact
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Student Absence Alerts Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Student Absence Alerts
            </h2>
            <p className="text-sm text-slate-500">
              Students who have reached the 5-absence warning limit or the 6-absence exclusion threshold.
            </p>
          </div>
          {alerts.length > 0 && (
            <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-700">
              {alerts.length} Flagged
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Checking student absence thresholds...
          </div>
        ) : alerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No students have reached the 5-absence warning limit.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Group</th>
                  <th className="px-4 py-3">Recorded Absences</th>
                  <th className="px-4 py-3">Alert Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {alerts.map((student) => {
                  const isLimitReached =
                    student.absentCount >= (student.absenceLimit || 6);
                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {student.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          ID: #{student.id} · {student.email}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                        {student.groupName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-bold text-red-700">
                        {student.absentCount} / {student.absenceLimit}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            isLimitReached
                              ? "border-red-300 bg-red-100 text-red-800"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {isLimitReached
                            ? `Exclusion Escalated (${student.exclusionStatus || "PENDING"})`
                            : "5-Absence Warning"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Reject Reason Modal */}
      {rejectModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              Reject Justification
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Provide a mandatory reason for rejecting{" "}
              <span className="font-semibold text-slate-800">
                {rejectModalItem.attendanceRecord?.student?.name ||
                  "this student"}
              </span>
              &apos;s justification.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDecision(rejectModalItem.id, "REJECTED", rejectReason);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Rejection Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g., Unreadable document or missing official stamp"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRejectModalItem(null);
                    setRejectReason("");
                  }}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingId === rejectModalItem.id}
                  className="cursor-pointer rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                >
                  {processingId === rejectModalItem.id
                    ? "Submitting..."
                    : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
