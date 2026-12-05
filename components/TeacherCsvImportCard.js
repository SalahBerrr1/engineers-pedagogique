"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { AttendanceExportButtons } from "@/components/AttendanceExportButtons";

export function TeacherCsvImportCard({
  session,
  initialLatestImport = null,
  onImportSaved,
}) {
  const t = useTranslations("AttendanceImportExport");
  const fileInputRef = useRef(null);

  const [latestImport, setLatestImport] = useState(initialLatestImport);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  useEffect(() => {
    let active = true;
    const role = localStorage.getItem("pui_role") || "TEACHER";
    const email = localStorage.getItem("pui_email") || "";

    const timer = setTimeout(() => {
      setPreview(null);
      setLatestImport(initialLatestImport);
      if (fileInputRef.current) fileInputRef.current.value = "";

      fetch(`/api/attendance/import/status?sessionId=${session.id}`, {
        headers: {
          "x-user-role": role,
          "x-user-email": email,
        },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (active && data) {
            setLatestImport(data.latestImport || null);
          }
        })
        .catch(() => {
          // ignore transient error
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [session.id, initialLatestImport]);

  const getAuthHeaders = () => ({
    "x-user-role": localStorage.getItem("pui_role") || "TEACHER",
    "x-user-email": localStorage.getItem("pui_email") || "",
  });

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const res = await fetch(
        `/api/attendance/import/template?sessionId=${session.id}`,
        { headers: getAuthHeaders() }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("templateError"));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `attendance-template-session-${session.id}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message || t("templateError"));
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPreviewLoading(true);
    setPreview(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sessionId", String(session.id));

      const res = await fetch("/api/attendance/import/preview", {
        method: "POST",
        headers: getAuthHeaders(),
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("previewError"));
      }
      setPreview(data);
    } catch (err) {
      toast.error(err.message || t("previewError"));
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview || !preview.validRows?.length) return;
    setConfirming(true);
    try {
      const res = await fetch("/api/attendance/import/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          sessionId: session.id,
          fileName: preview.fileName,
          rows: preview.validRows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("confirmError"));
      }
      setLatestImport(data);
      setPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success(t("importSuccess"));
      if (onImportSaved) {
        onImportSaved(session.id, data);
      }
    } catch (err) {
      toast.error(err.message || t("confirmError"));
    } finally {
      setConfirming(false);
    }
  };

  const mergedPreviewRows = preview
    ? [
        ...preview.validRows.map((r) => ({ ...r, isError: false })),
        ...preview.errorRows.map((r) => ({
          rowNumber: r.rowNumber,
          studentIdentifier: r.matricule,
          studentName: r.name,
          status: r.status,
          reason: r.reason,
          isError: true,
        })),
      ].sort((a, b) => (a.rowNumber || 0) - (b.rowNumber || 0))
    : [];

  return (
    <section className="no-print rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm dark:border-indigo-900/60 dark:bg-slate-900">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {t("importCardTitle")}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("importCardSubtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AttendanceExportButtons
            sessionId={session.id}
            hasImport={Boolean(latestImport)}
          />
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
        {latestImport ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {t("lastImportTitle")}:
              </span>{" "}
              <span className="font-mono text-indigo-700 dark:text-indigo-300">
                {latestImport.fileName}
              </span>{" "}
              <span className="text-slate-500 dark:text-slate-400">
                ({new Date(latestImport.createdAt).toLocaleString()})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                {t("present")}: {latestImport.presentCount ?? 0}
              </span>
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-700 dark:bg-red-950/70 dark:text-red-300">
                {t("absent")}: {latestImport.absentCount ?? 0}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("noImportYet")}
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          disabled={downloadingTemplate}
          onClick={handleDownloadTemplate}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {t("downloadTemplate")}
        </button>

        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60">
          <span>{previewLoading ? t("previewLoading") : t("chooseFile")}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            disabled={previewLoading}
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      </div>

      {preview && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                {t("validRows")}: {preview.validRows.length}
              </span>
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-800 dark:bg-red-950 dark:text-red-300">
                {t("errorRows")}: {preview.errorRows.length}
              </span>
              {preview.unmatchedStudents?.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {t("unmatchedStudents")}: {preview.unmatchedStudents.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="cursor-pointer rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {t("clearPreview")}
              </button>
              <button
                type="button"
                disabled={confirming || preview.validRows.length === 0}
                onClick={handleConfirm}
                className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {confirming ? t("confirming") : t("confirmImport")}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-start text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">{t("rowCol")}</th>
                  <th className="px-4 py-2.5">{t("matriculeCol")}</th>
                  <th className="px-4 py-2.5">{t("nameCol")}</th>
                  <th className="px-4 py-2.5">{t("statusCol")}</th>
                  <th className="px-4 py-2.5">{t("validationCol")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {mergedPreviewRows.map((row, idx) => (
                  <tr
                    key={`${row.rowNumber}-${idx}`}
                    className={
                      row.isError
                        ? "bg-red-50/80 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                        : "bg-emerald-50/60 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200"
                    }
                  >
                    <td className="px-4 py-2.5 font-mono">{row.rowNumber}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {row.studentIdentifier || "—"}
                    </td>
                    <td className="px-4 py-2.5">{row.studentName || "—"}</td>
                    <td className="px-4 py-2.5 font-semibold">
                      {row.status || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.isError ? (
                        <span className="font-medium text-red-700 dark:text-red-300">
                          {row.reason}
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                          {t("validBadge")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
