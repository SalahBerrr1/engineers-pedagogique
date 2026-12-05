"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";

export function ProgresSyncCard({ onSynced }) {
  const t = useTranslations("Progres");

  const [healthStatus, setHealthStatus] = useState("checking"); // "checking" | "online" | "offline"
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const [errorState, setErrorState] = useState(null);

  // Strictly read-only grades modal state (no inputs anywhere)
  const [gradesModalStudent, setGradesModalStudent] = useState(null);
  const [gradesLoading, setGradesLoading] = useState(false);
  const [gradesData, setGradesData] = useState(null);
  const [gradesError, setGradesError] = useState("");

  const getN1Headers = () => ({
    "x-user-role": localStorage.getItem("pui_role") || "N1",
    "x-user-email": localStorage.getItem("pui_email") || "n1@pui.edu",
  });

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/n1/progres/health", {
        headers: getN1Headers(),
      });
      const data = await res.json();
      setHealthStatus(data?.online ? "online" : "offline");
    } catch {
      setHealthStatus("offline");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      checkHealth();
    }, 0);
    return () => clearTimeout(timer);
  }, [checkHealth]);

  const handleSync = async () => {
    setSyncing(true);
    setErrorState(null);
    setResult(null);

    try {
      const res = await fetch("/api/n1/progres/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getN1Headers(),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();

      if (!res.ok) {
        const isUnavailable =
          res.status === 502 || data?.error === "PROGRES_UNAVAILABLE";
        if (isUnavailable) {
          setHealthStatus("offline");
        }
        setErrorState({
          message: isUnavailable
            ? t("unavailableError")
            : data?.error || t("syncError"),
          isUnavailable,
        });
        toast.error(
          isUnavailable ? t("unavailableError") : data?.error || t("syncError")
        );
        return;
      }

      setHealthStatus("online");
      setResult(data);
      toast.success(t("syncSuccessTitle"));
      if (onSynced) {
        onSynced(data);
      }
    } catch {
      setHealthStatus("offline");
      setErrorState({
        message: t("unavailableError"),
        isUnavailable: true,
      });
      toast.error(t("unavailableError"));
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenGrades = async (student) => {
    setGradesModalStudent(student);
    setGradesLoading(true);
    setGradesData(null);
    setGradesError("");

    try {
      const res = await fetch(
        `/api/progres/grades/${encodeURIComponent(student.student_id)}?semester=S1`,
        { headers: getN1Headers() }
      );
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 502 || data?.error === "PROGRES_UNAVAILABLE") {
          setGradesError(t("unavailableError"));
        } else if (res.status === 404) {
          setGradesError(t("notFoundInProgres"));
        } else {
          setGradesError(data?.error || t("unavailableError"));
        }
        return;
      }
      setGradesData(data);
    } catch {
      setGradesError(t("unavailableError"));
    } finally {
      setGradesLoading(false);
    }
  };

  const renderActionBadge = (action) => {
    if (action === "created") {
      return (
        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
          {t("actionCreated")}
        </span>
      );
    }
    if (action === "updated") {
      return (
        <span className="inline-flex rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
          {t("actionUpdated")}
        </span>
      );
    }
    if (action === "rejected") {
      return (
        <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-300">
          {t("actionRejected")}
        </span>
      );
    }
    return (
      <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
        {t("actionUnchanged")}
      </span>
    );
  };

  return (
    <section className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t("cardTitle")}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                healthStatus === "online"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : healthStatus === "offline"
                    ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
                    : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  healthStatus === "online"
                    ? "bg-emerald-500"
                    : healthStatus === "offline"
                      ? "bg-red-500"
                      : "animate-pulse bg-slate-400"
                }`}
              />
              {healthStatus === "online"
                ? t("online")
                : healthStatus === "offline"
                  ? t("offline")
                  : t("checking")}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("cardSubtitle")}
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSync}
          className="inline-flex cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {syncing && (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
          )}
          <span>{syncing ? t("loading") : t("loadButton")}</span>
        </button>
      </div>

      {/* Sync Result Summary + Imported Students Table */}
      {result && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-800/80 dark:bg-emerald-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {t("syncSuccessTitle")}
              </p>
              {result.syncedAt && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {t("syncedAt")}: {new Date(result.syncedAt).toLocaleString()}
                </span>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-lg bg-white/90 px-2.5 py-1 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                {t("created")}: {result.created ?? 0}
              </span>
              <span className="rounded-lg bg-white/90 px-2.5 py-1 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200">
                {t("updated")}: {result.updated ?? 0}
              </span>
              <span className="rounded-lg bg-white/90 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {t("unchanged")}: {result.unchanged ?? 0}
              </span>
              <span className="rounded-lg bg-white/90 px-2.5 py-1 text-red-700 dark:bg-red-900/60 dark:text-red-200">
                {t("rejected")}: {result.rejected ?? 0}
              </span>
            </div>
          </div>

          {Array.isArray(result.students) && result.students.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">{t("studentCol")}</th>
                    <th className="px-4 py-2.5">{t("matriculeCol")}</th>
                    <th className="px-4 py-2.5">{t("groupCol")}</th>
                    <th className="px-4 py-2.5">{t("specialtyCol")}</th>
                    <th className="px-4 py-2.5">{t("actionCol")}</th>
                    <th className="px-4 py-2.5">{t("reasonCol")}</th>
                    <th className="px-4 py-2.5 text-right">{t("actionsCol")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {result.students.map((st, idx) => (
                    <tr
                      key={`${st.student_id}-${idx}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {st.full_name}
                        </div>
                        {st.email && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {st.email}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {st.student_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                        {st.group}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                        {st.specialty}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {renderActionBadge(st.action)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {st.reason}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {st.action !== "rejected" && (
                          <button
                            type="button"
                            onClick={() => handleOpenGrades(st)}
                            className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                          >
                            {t("viewGrades")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Red Error Banner */}
      {errorState && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <p className="font-bold">{errorState.message}</p>
          {errorState.isUnavailable && (
            <p className="mt-1 text-red-700 dark:text-red-300">
              {t("unavailableHint")}
            </p>
          )}
        </div>
      )}

      {/* Strictly Read-Only PROGRES Grades Modal (No inputs anywhere) */}
      {gradesModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  {t("readOnlyBadge")}
                </span>
                <h3 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
                  {t("gradesModalTitle")} — {gradesModalStudent.full_name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {gradesModalStudent.student_id} · {gradesModalStudent.group} ·{" "}
                  {gradesModalStudent.specialty}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGradesModalStudent(null);
                  setGradesData(null);
                  setGradesError("");
                }}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {t("close")}
              </button>
            </div>

            <div className="mt-5">
              {gradesLoading ? (
                <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500 dark:text-slate-400">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  {t("loadingGrades")}
                </div>
              ) : gradesError ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {gradesError}
                </div>
              ) : !gradesData?.notes || gradesData.notes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  {t("noGrades")}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">{t("moduleCol")}</th>
                        <th className="px-4 py-3 text-right">{t("ccCol")}</th>
                        <th className="px-4 py-3 text-right">{t("tpCol")}</th>
                        <th className="px-4 py-3 text-right">{t("emdCol")}</th>
                        <th className="px-4 py-3 text-right">
                          {t("averageCol")}
                        </th>
                        <th className="px-4 py-3 text-right">
                          {t("creditsCol")}
                        </th>
                        <th className="px-4 py-3 text-right">
                          {t("statusCol")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                      {gradesData.notes.map((note, idx) => {
                        const isValidated = String(note.status || "")
                          .toUpperCase()
                          .includes("VALID");
                        return (
                          <tr
                            key={`${note.module_code}-${idx}`}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {note.module_name}
                              </div>
                              <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                {note.module_code} · {note.semester}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {note.cc}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {note.tp}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {note.emd}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                              {note.moyenne}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {note.credits}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                  isValidated
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
                                }`}
                              >
                                {note.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
