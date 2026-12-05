"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/ChartCard";

const emptySubscribe = () => () => {};

export function DeanAnalyticsCharts({ refreshKey = 0 }) {
  const t = useTranslations("AnalyticsCharts");
  const { resolvedTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchStats = useCallback(async () => {
    try {
      const role = localStorage.getItem("pui_role") || "N2";
      const email = localStorage.getItem("pui_email") || "";
      const res = await fetch("/api/n2/stats", {
        headers: {
          "x-user-role": role,
          "x-user-email": email,
        },
      });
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
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchStats();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchStats, refreshKey]);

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
    totalRooms: 0,
    available: 0,
    maintenance: 0,
    departments: 0,
  };

  const roomsByStatus = (data?.roomsByStatus || []).map((item) => ({
    ...item,
    label:
      item.status === "AVAILABLE"
        ? t("n2.statusAvailable")
        : t("n2.statusMaintenance"),
    color: item.status === "AVAILABLE" ? "#10b981" : "#ef4444",
  }));
  const hasRoomsData = roomsByStatus.some((r) => r.count > 0);
  const roomsPerDepartment = data?.roomsPerDepartment || [];
  const occupancyByDay = data?.occupancyByDay || [];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {t("n2.sectionTitle")}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("n2.sectionSubtitle")}
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n2.totalRooms")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : kpis.totalRooms}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n2.availableRooms")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {loading ? "—" : kpis.available}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n2.maintenanceRooms")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-red-600 dark:text-red-400">
            {loading ? "—" : kpis.maintenance}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("n2.departments")}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {loading ? "—" : kpis.departments}
          </p>
        </div>
      </div>

      {/* Responsive Charts Grid: 1 col mobile, 2 cols desktop */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Donut: Rooms by status */}
        <ChartCard
          title={t("n2.roomsByStatusTitle")}
          subtitle={t("n2.roomsByStatusSubtitle")}
          loading={loading || !mounted}
          error={error}
          onRetry={fetchStats}
          isEmpty={!hasRoomsData}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={roomsByStatus}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={86}
                paddingAngle={3}
              >
                {roomsByStatus.map((entry) => (
                  <Cell key={entry.status} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: "12px", color: axisColor }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Bar: Rooms per department */}
        <ChartCard
          title={t("n2.roomsPerDeptTitle")}
          subtitle={t("n2.roomsPerDeptSubtitle")}
          loading={loading || !mounted}
          error={error}
          onRetry={fetchStats}
          isEmpty={roomsPerDepartment.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={roomsPerDepartment}
              margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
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
                name={t("n2.roomsCount")}
                fill="#3b82f6"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="maintenance"
                name={t("n2.maintenanceCount")}
                fill="#f59e0b"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Bar: Occupancy by day (spans 2 columns on desktop) */}
        <ChartCard
          title={t("n2.occupancyByDayTitle")}
          subtitle={t("n2.occupancyByDaySubtitle")}
          loading={loading || !mounted}
          error={error}
          onRetry={fetchStats}
          isEmpty={occupancyByDay.length === 0}
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={occupancyByDay}
              margin={{ top: 8, right: 16, left: -8, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis
                dataKey="day"
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <YAxis
                domain={[0, 100]}
                unit="%"
                tick={{ fill: axisColor, fontSize: 11 }}
                stroke={gridColor}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value, _name, props) => [
                  `${value}% (${props.payload.usedSlots}/${props.payload.totalSlots} ${t("n2.slotsUsed")})`,
                  t("n2.occupancyPct"),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "12px", color: axisColor }} />
              <Bar
                dataKey="percent"
                name={t("n2.occupancyPct")}
                fill="#6366f1"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </section>
  );
}
