"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/ChartCard";

const emptySubscribe = () => () => {};

export function RectorateAnalyticsCharts() {
  const t = useTranslations("AnalyticsCharts");
  const { resolvedTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [range, setRange] = useState("30d");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchStats = useCallback(
    async (selectedRange) => {
      try {
        const role = localStorage.getItem("pui_role") || "N3";
        const email = localStorage.getItem("pui_email") || "";
        const res = await fetch(
          `/api/n3/stats?range=${encodeURIComponent(selectedRange)}`,
          {
            headers: {
              "x-user-role": role,
              "x-user-email": email,
            },
          }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || t("errorLoading"));
        }
        setError("");
        setData(json);
      } catch (err) {
        setError(err.message || t("errorLoading"));
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchStats(range);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchStats, range]);

  const handleRangeChange = (nextRange) => {
    setRange(nextRange);
    setLoading(true);
  };

  const isDark = mounted && resolvedTheme === "dark";
  const axisColor = isDark ? "#94a3b8" : "#475569";
  const gridColor = isDark ? "#1e293b" : "#e2e8f0";
  const tooltipStyle = {
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    borderColor: isDark ? "#334155" : "#e2e8f0",
    color: isDark ? "#f8fafc" : "#0f172a",
    borderRadius: "0.75rem",
    fontSize: "12px",
  };

  const kpis = data?.kpis || {
    totalRequests: 0,
    thisMonth: 0,
    departmentsConcerned: 0,
  };
  const requestsOverTime = data?.requestsOverTime || [];
  const requestsByDepartment = data?.requestsByDepartment || [];

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t("n3.sectionTitle")}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("n3.sectionSubtitle")}
          </p>
        </div>

        {/* 30d / 90d / all Range Selector */}
        <div className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {[
            { id: "30d", label: t("n3.range30d") },
            { id: "90d", label: t("n3.range90d") },
            { id: "all", label: t("n3.rangeAll") },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleRangeChange(opt.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                range === opt.id
                  ? "bg-purple-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n3.totalRequests")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-purple-600 dark:text-purple-400">
            {loading ? "—" : kpis.totalRequests}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n3.thisMonth")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {loading ? "—" : kpis.thisMonth}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n3.departmentsConcerned")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : kpis.departmentsConcerned}
          </p>
        </div>
      </div>

      {/* Responsive Charts Grid: 1 col mobile, 2 cols desktop */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Line: Exclusion requests over time */}
        <ChartCard
          title={t("n3.overTimeTitle")}
          subtitle={t("n3.overTimeSubtitle")}
          loading={loading || !mounted}
          error={error}
          onRetry={() => fetchStats(range)}
          isEmpty={requestsOverTime.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={requestsOverTime}
              margin={{ top: 8, right: 16, left: -12, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis
                dataKey="date"
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: "12px", color: axisColor }} />
              <Line
                type="monotone"
                dataKey="count"
                name={t("n3.requestsLabel")}
                stroke="#9333ea"
                strokeWidth={2.5}
                dot={{ r: 4, fill: "#9333ea" }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Bar: Requests by department */}
        <ChartCard
          title={t("n3.byDeptTitle")}
          subtitle={t("n3.byDeptSubtitle")}
          loading={loading || !mounted}
          error={error}
          onRetry={() => fetchStats(range)}
          isEmpty={requestsByDepartment.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={requestsByDepartment}
              margin={{ top: 8, right: 16, left: -12, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis
                dataKey="department"
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: "12px", color: axisColor }} />
              <Bar
                dataKey="count"
                name={t("n3.requestsLabel")}
                fill="#ec4899"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </section>
  );
}
