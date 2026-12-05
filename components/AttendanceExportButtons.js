"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";

export function AttendanceExportButtons({
  sessionId,
  hasImport = false,
  compact = false }) {
  const t = useTranslations("AttendanceImportExport");
  const locale = useLocale();
  const [openMenu, setOpenMenu] = useState(null);
  const [downloadingKey, setDownloadingKey] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleDownload = async (source, format, statusFilter = "ALL") => {
    const key = `${source}-${format}-${statusFilter}`;
    setDownloadingKey(key);
    setOpenMenu(null);

    try {
      const res = await fetch(
        `/api/attendance/export?sessionId=${sessionId}&source=${source}&format=${format}&statusFilter=${statusFilter}&locale=${locale}`
      );

      if (!res.ok) {
        let message = t("exportError");
        try {
          const errData = await res.json();
          if (errData?.error) message = errData.error;
        } catch {
          // ignore non-json
        }
        throw new Error(message);
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/i.exec(disposition);
      const filename =
        match?.[1] || `attendance-${source}-session-${sessionId}.${format}`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(t("exportSuccess"));
    } catch (err) {
      toast.error(err.message || t("exportError"));
    } finally {
      setDownloadingKey(null);
    }
  };

  const btnPadding = compact ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-xs";

  return (
    <div ref={containerRef} className="inline-flex flex-wrap items-center gap-2">
      <div
        className="relative"
        title={!hasImport ? t("noImportTooltip") : undefined}
      >
        <button
          type="button"
          disabled={!hasImport || Boolean(downloadingKey)}
          onClick={() =>
            setOpenMenu((prev) => (prev === "imported" ? null : "imported"))
          }
          className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold transition ${btnPadding} ${
            hasImport
              ? "cursor-pointer border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
              : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-500"
          }`}
        >
          <span>
            {downloadingKey?.startsWith("imported-")
              ? t("exporting")
              : t("importedList")}
          </span>
          <svg
            className="h-3.5 w-3.5"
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
        </button>

        {openMenu === "imported" && hasImport && (
          <div className="absolute end-0 z-30 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => handleDownload("imported", "pdf", "ALL")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-950 dark:text-red-300">
                PDF
              </span>
              <span>{t("exportAllPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("imported", "pdf", "PRESENT")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                PDF
              </span>
              <span>{t("exportPresentPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("imported", "pdf", "ABSENT")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                PDF
              </span>
              <span>{t("exportAbsentPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("imported", "xlsx", "ALL")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                XLSX
              </span>
              <span>{t("exportExcel")}</span>
            </button>
          </div>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          disabled={Boolean(downloadingKey)}
          onClick={() =>
            setOpenMenu((prev) => (prev === "platform" ? null : "platform"))
          }
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 ${btnPadding}`}
        >
          <span>
            {downloadingKey?.startsWith("platform-")
              ? t("exporting")
              : t("platformList")}
          </span>
          <svg
            className="h-3.5 w-3.5"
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
        </button>

        {openMenu === "platform" && (
          <div className="absolute end-0 z-30 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => handleDownload("platform", "pdf", "ALL")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-950 dark:text-red-300">
                PDF
              </span>
              <span>{t("exportAllPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("platform", "pdf", "PRESENT")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                PDF
              </span>
              <span>{t("exportPresentPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("platform", "pdf", "ABSENT")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                PDF
              </span>
              <span>{t("exportAbsentPdf")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload("platform", "xlsx", "ALL")}
              className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                XLSX
              </span>
              <span>{t("exportExcel")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
