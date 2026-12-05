"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDateTime } from "@/lib/format";

export default function AuditLogPage() {
  const locale = useLocale();
  const t = useTranslations("AuditLog");
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAudit = useCallback(async (targetPage = 1) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/audit?page=${targetPage}&limit=50`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("loadError"));
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      setPage(data.page || targetPage);
      setTotalPages(data.totalPages || 1);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message || t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAudit(1);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAudit]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
            RG-16
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t("subtitle")} ({total})
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAudit(page)}
          className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          {t("refresh")}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">
            {t("loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            {t("empty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start">{t("timeCol")}</th>
                  <th className="px-4 py-3 text-start">{t("authorCol")}</th>
                  <th className="px-4 py-3 text-start">{t("actionCol")}</th>
                  <th className="px-4 py-3 text-start">{t("objectCol")}</th>
                  <th className="px-4 py-3 text-start">{t("reasonCol")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td
                      dir="ltr"
                      className="whitespace-nowrap px-4 py-3 text-start font-mono text-xs text-slate-500"
                    >
                      {formatDateTime(row.createdAt, locale)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {row.actorName || row.actorEmail || `#${row.actorId ?? "-"}`}
                      </div>
                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {row.actorRole}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <code
                        dir="ltr"
                        className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                      >
                        {row.action}
                      </code>
                    </td>
                    <td
                      dir="ltr"
                      className="whitespace-nowrap px-4 py-3 text-start text-xs text-slate-700 dark:text-slate-300"
                    >
                      {row.objectType}
                      {row.objectId ? ` #${row.objectId}` : ""}
                    </td>
                    <td
                      dir="auto"
                      className="max-w-xs truncate px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                      title={row.reason || ""}
                    >
                      {row.reason || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => loadAudit(page - 1)}
              className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              {t("prev")}
            </button>
            <span className="text-slate-500">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => loadAudit(page + 1)}
              className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              {t("next")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
