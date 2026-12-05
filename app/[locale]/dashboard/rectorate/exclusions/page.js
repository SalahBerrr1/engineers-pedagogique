"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

export default function RectorateAuditExclusionsPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("RectoratePortal.exclusions");
  const tRoot = useTranslations("RectoratePortal");
  const tCommon = useTranslations("Common");

  const [exclusions, setExclusions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchExclusions = useCallback(async () => {
    try {
      const res = await fetch("/api/rectorate/exclusions", {
        headers: { "x-user-role": "N3" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load global exclusions audit.");
      }
      setError("");
      setExclusions(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unexpected error loading exclusions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const role = localStorage.getItem("pui_role");
    if (role !== "N3") {
      router.replace(`/${locale}/login`);
      return;
    }
    const timer = setTimeout(() => {
      fetchExclusions();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchExclusions, locale, router]);

  const renderStatusBadge = (item) => {
    const status = (item.status || "PENDING").toUpperCase();
    if (status === "APPROVED") {
      return (
        <div className="flex flex-col items-start gap-0.5">
          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {t("statusApproved")}
          </span>
          {item.decidedByName && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t("decidedBy")} {item.decidedByName}
            </span>
          )}
        </div>
      );
    }
    if (status === "REJECTED") {
      return (
        <div className="flex flex-col items-start gap-0.5">
          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
            {t("statusRejected")}
          </span>
          {item.decidedByName && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t("decidedBy")} {item.decidedByName}
            </span>
          )}
        </div>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        {t("statusPending")}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-300">
            {t("badge")}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t("subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            fetchExclusions();
          }}
          className="inline-flex cursor-pointer items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.8}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"
            />
          </svg>
          {tRoot("refresh")}
        </button>
      </div>

      {/* Read-Only Audit Notice */}
      <div className="flex items-center gap-3 rounded-xl border border-purple-200 bg-purple-50/70 px-4 py-3 text-xs font-medium text-purple-800 dark:border-purple-900/60 dark:bg-purple-950/30 dark:text-purple-200">
        <svg
          className="h-4 w-4 shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.8}
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11.25 11.25l.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"
          />
        </svg>
        <span>{t("readOnlyNotice")}</span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Audit Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("studentName")}
                </th>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("faculty")}
                </th>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("department")}
                </th>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("reason")}
                </th>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("status")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {tCommon("loading")}
                  </td>
                </tr>
              ) : exclusions.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {t("empty")}
                  </td>
                </tr>
              ) : (
                exclusions.map((item) => (
                  <tr
                    key={item.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {item.studentName}
                      </div>
                      {item.studentEmail && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {item.studentEmail}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-700 dark:text-slate-300">
                      {item.faculty}
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {item.department}
                      </div>
                      {item.groupName && (
                        <span className="mt-0.5 inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          {item.groupName}
                        </span>
                      )}
                    </td>
                    <td className="max-w-xs px-6 py-4 text-sm text-slate-600 dark:text-slate-300">
                      {item.reason}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      {renderStatusBadge(item)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
