"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { RattrapageModal } from "@/components/RattrapageModal";
import { AttendanceExportButtons } from "@/components/AttendanceExportButtons";

const SESSION_STATUS_STYLES = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  CANCELLED: "border-red-200 bg-red-50 text-red-700",
  TEACHER_ABSENT: "border-red-300 bg-red-100 text-red-800",
  UNASSIGNED: "border-slate-300 bg-slate-100 text-slate-700" };

const RATTRAPAGE_STATUS_STYLES = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REJECTED: "border-red-200 bg-red-50 text-red-700" };

export default function TeacherDashboardPage() {
  const locale = useLocale();
  const t = useTranslations("TeacherDashboard");
  const tRat = useTranslations("Rattrapage");
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  const [rattrapages, setRattrapages] = useState([]);
  const [loadingRattrapages, setLoadingRattrapages] = useState(true);
  const [isRattrapageModalOpen, setIsRattrapageModalOpen] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions", {
        headers: { } });
      if (!res.ok) throw new Error("Failed to load sessions.");
      const data = await res.json();
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || "Unable to load teacher schedule.");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const fetchRattrapages = useCallback(async () => {
    try {
      const res = await fetch("/api/rattrapages", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load rattrapage requests.");
      const data = await res.json();
      setRattrapages(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || "Unable to load rattrapage requests.");
    } finally {
      setLoadingRattrapages(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      fetch("/api/sessions", { headers: { } }).then((r) => r.json()),
      fetch("/api/rattrapages", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : []
      ),
    ])
      .then(([sessionData, rattrapageData]) => {
        if (!active) return;
        if (Array.isArray(sessionData)) setSessions(sessionData);
        if (Array.isArray(rattrapageData)) setRattrapages(rattrapageData);
      })
      .catch(() => {
        if (active) toast.error("Unable to load teacher schedule.");
      })
      .finally(() => {
        if (active) {
          setLoadingSessions(false);
          setLoadingRattrapages(false);
        }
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
        body: JSON.stringify({ status: "CANCELLED" }) });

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

  const handleRefreshAll = () => {
    fetchSessions();
    fetchRattrapages();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t("subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsRattrapageModalOpen(true)}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 4.5v15m7.5-7.5h-15"
            />
          </svg>
          <span>{tRat("addButton")}</span>
        </button>
      </div>

      {/* Teacher Schedule */}
      <section
        id="timetable"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t("scheduledSessions")} ({sessions.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("hint")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshAll}
            className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {t("refresh")}
          </button>
        </div>

        {loadingSessions ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {t("loading")}
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {t("empty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3.5">{t("module")}</th>
                  <th className="px-6 py-3.5">{t("room")}</th>
                  <th className="px-6 py-3.5">{t("day")}</th>
                  <th className="px-6 py-3.5">{t("time")}</th>
                  <th className="px-6 py-3.5">{t("status")}</th>
                  <th className="px-6 py-3.5 text-end">{t("actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {sessions.map((session) => {
                  const isCancelled = session.status === "CANCELLED";
                  const isUnassigned = session.status === "UNASSIGNED";
                  const isTeacherAbsent = session.status === "TEACHER_ABSENT";
                  return (
                    <tr key={session.id} className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {session.module?.name || `Module #${session.moduleId}`}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {session.type} · {session.group?.name || "All Groups / Promotion"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700 dark:text-slate-300">
                        {session.room?.code || "Unassigned"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600 dark:text-slate-300">
                        {session.day || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600 dark:text-slate-300">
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
                      <td className="whitespace-nowrap px-6 py-4 text-end">
                        <div className="inline-flex items-center gap-2">
                          {isCancelled || isUnassigned || isTeacherAbsent ? (
                            <span
                              title={
                                isTeacherAbsent
                                  ? "Marked absent (> 15 min late). Contact N1 to regularize."
                                  : undefined
                              }
                              className="cursor-not-allowed rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-400 dark:bg-slate-800"
                            >
                              {t("takeAttendance")}
                            </span>
                          ) : (
                            <Link
                              href={`/${locale}/dashboard/teacher/attendance?sessionId=${session.id}`}
                              className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
                            >
                              {t("takeAttendance")}
                            </Link>
                          )}

                          {!isUnassigned && (
                            <AttendanceExportButtons
                              sessionId={session.id}
                              hasImport={Boolean(session.latestImport)}
                              compact
                            />
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeclareAbsence(session.id)}
                            disabled={isCancelled || cancellingId === session.id}
                            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                              isCancelled
                                ? "cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-slate-800"
                                : "cursor-pointer border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"
                            }`}
                          >
                            {cancellingId === session.id
                              ? "..."
                              : isCancelled
                                ? t("cancelled")
                                : t("declareAbsence")}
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

      {/* Teacher's Rattrapage Requests */}
      <section
        id="rattrapages"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {tRat("myRequestsTitle")} ({rattrapages.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tRat("myRequestsSubtitle")}
            </p>
          </div>
        </div>

        {loadingRattrapages ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {tRat("loading")}
          </div>
        ) : rattrapages.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            {tRat("myRequestsEmpty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3.5">{tRat("module")}</th>
                  <th className="px-6 py-3.5">{tRat("room")}</th>
                  <th className="px-6 py-3.5">{tRat("day")}</th>
                  <th className="px-6 py-3.5">{tRat("time")}</th>
                  <th className="px-6 py-3.5">{tRat("status")}</th>
                  <th className="px-6 py-3.5">{tRat("note")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {rattrapages.map((req) => (
                  <tr key={req.id} className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {req.module?.name || `Module #${req.moduleId}`}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {req.type} · {req.group?.name || tRat("allGroups")}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700 dark:text-slate-300">
                      {req.room?.code || "—"}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-600 dark:text-slate-300">
                      {req.day}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-600 dark:text-slate-300">
                      {req.time}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          RATTRAPAGE_STATUS_STYLES[req.status] || RATTRAPAGE_STATUS_STYLES.PENDING
                        }`}
                      >
                        {tRat(`status_${req.status}`)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-600 dark:text-slate-400">
                      {req.decisionReason || req.reason || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RattrapageModal
        open={isRattrapageModalOpen}
        onClose={() => setIsRattrapageModalOpen(false)}
        teacherSessions={sessions}
        onSubmitted={() => {
          fetchRattrapages();
        }}
      />
    </div>
  );
}
