"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { RectorateAnalyticsCharts } from "@/components/RectorateAnalyticsCharts";
import { RoomOccupancyHeatmap } from "@/components/RoomOccupancyHeatmap";

export default function RectorateGlobalDashboardPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("RectoratePortal");
  const tCommon = useTranslations("Common");

  const [stats, setStats] = useState(null);
  const [faculties, setFaculties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [isAddFacultyOpen, setIsAddFacultyOpen] = useState(false);
  const [facultyCode, setFacultyCode] = useState("");
  const [facultyName, setFacultyName] = useState("");
  const [facultyDeanName, setFacultyDeanName] = useState("");
  const [creatingFaculty, setCreatingFaculty] = useState(false);

  const handleCreateFaculty = async (e) => {
    e.preventDefault();
    const code = facultyCode.trim().toUpperCase();
    const name = facultyName.trim();
    if (!code || !name) {
      toast.error(t("faculties.missingFields"));
      return;
    }

    setCreatingFaculty(true);
    try {
      const res = await fetch("/api/rectorate/faculties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          deanName: facultyDeanName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("faculties.createError"));
      }
      toast.success(t("faculties.createSuccess"));
      setFacultyCode("");
      setFacultyName("");
      setFacultyDeanName("");
      setIsAddFacultyOpen(false);
      await fetchOverview();
    } catch (err) {
      toast.error(err.message || t("faculties.createError"));
    } finally {
      setCreatingFaculty(false);
    }
  };

  const fetchOverview = useCallback(async () => {
    try {
      const headers = { };
      const [statsRes, facRes] = await Promise.all([
        fetch("/api/rectorate/stats", { headers }),
        fetch("/api/rectorate/faculties", { headers }),
      ]);

      const [statsData, facData] = await Promise.all([
        statsRes.json(),
        facRes.json(),
      ]);

      if (!statsRes.ok) {
        throw new Error(statsData.error || "Failed to load global statistics.");
      }
      if (!facRes.ok) {
        throw new Error(facData.error || "Failed to load faculties overview.");
      }

      setError("");
      setStats(statsData);
      setFaculties(Array.isArray(facData) ? facData : []);
    } catch (err) {
      setError(err.message || "Unexpected error loading dashboard.");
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
      fetchOverview();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchOverview, locale, router]);

  return (
    <div className="space-y-8">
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
            fetchOverview();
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
          {t("refresh")}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* N3 Exclusion Analytics Charts Section */}
      <RectorateAnalyticsCharts />

      {/* Campus Room Occupancy Heatmap */}
      <RoomOccupancyHeatmap />

      {/* 4 Global KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Faculties */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("kpis.totalFaculties")}
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : stats?.totalFaculties ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {loading
              ? tCommon("loading")
              : `${stats?.totalDepartments ?? 0} ${t("kpis.departmentsCount")}`}
          </p>
        </div>

        {/* Total Students */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("kpis.totalStudents")}
          </p>
          <p className="mt-2 text-3xl font-bold text-indigo-600 dark:text-indigo-400">
            {loading ? "—" : stats?.totalStudents ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {loading
              ? tCommon("loading")
              : `${stats?.totalTeachers ?? 0} ${t("kpis.teachersCount")}`}
          </p>
        </div>

        {/* Global Absence Rate */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("kpis.globalAbsenceRate")}
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-600 dark:text-amber-400">
            {loading ? "—" : `${stats?.globalAbsenceRatePct ?? 0}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("kpis.acrossAllFaculties")}
          </p>
        </div>

        {/* Room Utilization Rate */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("kpis.roomUtilization")}
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
            {loading ? "—" : `${stats?.globalRoomUtilizationPct ?? 0}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("kpis.campusWide")}
          </p>
        </div>
      </div>

      {/* Faculties Overview Table */}
      <section
        id="faculties"
        className="scroll-mt-8 rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t("faculties.title")}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t("faculties.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddFacultyOpen(true)}
            className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-purple-700"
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
            <span>{t("faculties.addButton")}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("faculties.faculty")}
                </th>
                <th className="px-6 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("faculties.departments")}
                </th>
                <th className="px-6 py-3.5 text-end text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("faculties.students")}
                </th>
                <th className="px-6 py-3.5 text-end text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t("faculties.teachers")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
              {loading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {tCommon("loading")}
                  </td>
                </tr>
              ) : faculties.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {t("faculties.empty")}
                  </td>
                </tr>
              ) : (
                faculties.map((faculty) => (
                  <tr
                    key={faculty.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {faculty.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {faculty.id}
                        {faculty.deanName ? ` · ${faculty.deanName}` : ""}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {Array.isArray(faculty.departments) &&
                      faculty.departments.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {faculty.departments.map((dept) => (
                            <span
                              key={dept.id}
                              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {dept.name}
                              {dept.code ? ` (${dept.code})` : ""}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs italic text-slate-400 dark:text-slate-500">
                          {t("faculties.noDepartments")}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-end text-sm font-semibold text-slate-900 dark:text-white">
                      {faculty.studentsCount}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-end text-sm font-semibold text-slate-900 dark:text-white">
                      {faculty.teachersCount}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Faculty Modal */}
      {isAddFacultyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t("faculties.modalTitle")}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t("faculties.modalSubtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddFacultyOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateFaculty} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("faculties.codeLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={facultyCode}
                  onChange={(e) => setFacultyCode(e.target.value.toUpperCase())}
                  placeholder={t("faculties.codePlaceholder")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("faculties.nameLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={facultyName}
                  onChange={(e) => setFacultyName(e.target.value)}
                  placeholder={t("faculties.namePlaceholder")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("faculties.deanLabel")}
                </label>
                <input
                  type="text"
                  value={facultyDeanName}
                  onChange={(e) => setFacultyDeanName(e.target.value)}
                  placeholder={t("faculties.deanPlaceholder")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddFacultyOpen(false)}
                  className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {tCommon("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={creatingFaculty || !facultyCode.trim() || !facultyName.trim()}
                  className="cursor-pointer rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50"
                >
                  {creatingFaculty ? t("faculties.creating") : t("faculties.createSubmit")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
