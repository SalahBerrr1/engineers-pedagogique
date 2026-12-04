"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

export default function RectorateCalendarPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("RectoratePortal.calendar");
  const tCommon = useTranslations("Common");

  const [form, setForm] = useState({
    academicYear: "2025-2026",
    s1Start: "",
    s1End: "",
    s2Start: "",
    s2End: "",
    ramadanStart: "",
    ramadanEnd: "",
    holidays: [],
  });
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayLabel, setNewHolidayLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fetchCalendar = useCallback(async () => {
    try {
      const res = await fetch("/api/calendar", {
        headers: { "x-user-role": "N3" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load university calendar.");
      }
      setError("");
      setForm({
        academicYear: data.academicYear || "2025-2026",
        s1Start: data.s1Start || "",
        s1End: data.s1End || "",
        s2Start: data.s2Start || "",
        s2End: data.s2End || "",
        ramadanStart: data.ramadanStart || "",
        ramadanEnd: data.ramadanEnd || "",
        holidays: Array.isArray(data.holidays) ? data.holidays : [],
      });
    } catch (err) {
      setError(err.message || "Unexpected error loading calendar.");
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
      fetchCalendar();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchCalendar, locale, router]);

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleAddHoliday = () => {
    if (!newHolidayDate.trim()) return;
    const entry = {
      date: newHolidayDate.trim(),
      label: newHolidayLabel.trim() || "Holiday",
    };
    setForm((prev) => ({
      ...prev,
      holidays: [...prev.holidays, entry],
    }));
    setNewHolidayDate("");
    setNewHolidayLabel("");
  };

  const handleRemoveHoliday = (index) => {
    setForm((prev) => ({
      ...prev,
      holidays: prev.holidays.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/calendar", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "N3",
        },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("saveError"));
      }
      setForm({
        academicYear: data.academicYear || form.academicYear,
        s1Start: data.s1Start || "",
        s1End: data.s1End || "",
        s2Start: data.s2Start || "",
        s2End: data.s2End || "",
        ramadanStart: data.ramadanStart || "",
        ramadanEnd: data.ramadanEnd || "",
        holidays: Array.isArray(data.holidays) ? data.holidays : [],
      });
      toast.success(t("savedToast"));
    } catch (err) {
      const message = err.message || t("saveError");
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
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

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {tCommon("loading")}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Academic Year & Semesters */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t("academicYearSection")}
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("academicYear")}
                </label>
                <input
                  type="text"
                  required
                  value={form.academicYear}
                  onChange={(e) =>
                    handleFieldChange("academicYear", e.target.value)
                  }
                  placeholder={t("academicYearPlaceholder")}
                  className="mt-1.5 w-full max-w-xs rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("s1Start")}
                </label>
                <input
                  type="date"
                  required
                  value={form.s1Start}
                  onChange={(e) => handleFieldChange("s1Start", e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("s1End")}
                </label>
                <input
                  type="date"
                  required
                  value={form.s1End}
                  onChange={(e) => handleFieldChange("s1End", e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="hidden lg:block" />

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("s2Start")}
                </label>
                <input
                  type="date"
                  required
                  value={form.s2Start}
                  onChange={(e) => handleFieldChange("s2Start", e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("s2End")}
                </label>
                <input
                  type="date"
                  required
                  value={form.s2End}
                  onChange={(e) => handleFieldChange("s2End", e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Ramadan Window */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t("ramadanSection")}
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("ramadanStart")}
                </label>
                <input
                  type="date"
                  required
                  value={form.ramadanStart}
                  onChange={(e) =>
                    handleFieldChange("ramadanStart", e.target.value)
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("ramadanEnd")}
                </label>
                <input
                  type="date"
                  required
                  value={form.ramadanEnd}
                  onChange={(e) =>
                    handleFieldChange("ramadanEnd", e.target.value)
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Official Holidays */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t("holidaysSection")}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t("holidaysSubtitle")}
            </p>

            {/* Add Holiday Row */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("holidayDate")}
                </label>
                <input
                  type="date"
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {t("holidayLabel")}
                </label>
                <input
                  type="text"
                  value={newHolidayLabel}
                  onChange={(e) => setNewHolidayLabel(e.target.value)}
                  placeholder={t("holidayLabelPlaceholder")}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={handleAddHoliday}
                disabled={!newHolidayDate}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-purple-200 bg-purple-50 px-4 py-2 text-sm font-semibold text-purple-700 transition hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300 dark:hover:bg-purple-900/60"
              >
                + {t("addHoliday")}
              </button>
            </div>

            {/* Holidays List */}
            <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {form.holidays.length === 0 ? (
                <div className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t("noHolidays")}
                </div>
              ) : (
                form.holidays.map((holiday, idx) => (
                  <div
                    key={`${holiday.date}-${idx}`}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {holiday.date}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-white">
                        {holiday.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveHoliday(idx)}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      {t("remove")}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Save Button */}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-purple-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? t("saving") : t("saveButton")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
