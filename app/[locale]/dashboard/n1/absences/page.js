"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";

export default function N1StudentAbsencesPage() {
  const t = useTranslations("N1Dashboard");
  const tCommon = useTranslations("Common");

  const [studentAbsenceGroups, setStudentAbsenceGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exclusionModalStudent, setExclusionModalStudent] = useState(null);
  const [exclusionReason, setExclusionReason] = useState("");
  const [isSubmittingExclusion, setIsSubmittingExclusion] = useState(false);

  const loadStudentAbsences = useCallback(async () => {
    const res = await fetch("/api/n1/student-absences", {
      headers: { "x-user-role": "N1" },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to load student absences.");
    }
    return Array.isArray(data) ? data : [];
  }, []);

  useEffect(() => {
    let active = true;
    loadStudentAbsences()
      .then((groups) => {
        if (active) setStudentAbsenceGroups(groups);
      })
      .catch((err) => {
        if (active) {
          toast.error(err.message || "Unable to load student absences.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadStudentAbsences]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const groups = await loadStudentAbsences();
      setStudentAbsenceGroups(groups);
    } catch (err) {
      toast.error(err.message || "Refresh failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemandExclusion = async (e) => {
    e.preventDefault();
    if (!exclusionModalStudent) return;
    const reason = exclusionReason.trim();
    if (!reason) {
      toast.error("Please provide a reason for the exclusion request.");
      return;
    }

    setIsSubmittingExclusion(true);
    try {
      const res = await fetch("/api/exclusions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "N1",
        },
        body: JSON.stringify({
          studentId: exclusionModalStudent.id,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit exclusion request.");
      }
      toast.success(
        data.message || "Exclusion request sent to the Dean (N2)."
      );
      setExclusionModalStudent(null);
      setExclusionReason("");
      const updated = await loadStudentAbsences();
      setStudentAbsenceGroups(updated);
    } catch (err) {
      toast.error(err.message || "Unable to submit exclusion request.");
    } finally {
      setIsSubmittingExclusion(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-0.5 text-xs font-semibold text-red-700">
            N1 Oversight · Exclusions
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {t("studentAbsences.title")}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t("studentAbsences.subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          {t("studentAbsences.refresh")}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          {tCommon("loading")}
        </div>
      ) : studentAbsenceGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
          {t("studentAbsences.empty")}
        </div>
      ) : (
        <div className="space-y-5">
          {studentAbsenceGroups.map((specGroup) => (
            <section
              key={specGroup.specialty}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-3.5">
                <h2 className="text-sm font-bold text-slate-900">
                  {t("studentAbsences.specialty")}: {specGroup.specialty}
                </h2>
                <span className="text-xs font-medium text-slate-500">
                  {specGroup.students.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3.5">
                        {t("studentAbsences.studentName")}
                      </th>
                      <th className="px-6 py-3.5">
                        {t("studentAbsences.group")}
                      </th>
                      <th className="px-6 py-3.5">
                        {t("studentAbsences.totalAbsences")}
                      </th>
                      <th className="px-6 py-3.5 text-right">
                        {t("studentAbsences.actions")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {specGroup.students.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-4">
                          <div className="font-semibold text-slate-900">
                            {st.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {st.email}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                          {st.group}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              st.absences >= 6
                                ? "border-red-200 bg-red-50 text-red-700"
                                : st.absences >= 4
                                  ? "border-amber-200 bg-amber-50 text-amber-700"
                                  : "border-slate-200 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {st.absences}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-right">
                          {st.absences >= 6 ? (
                            <div className="inline-flex items-center gap-2">
                              {st.exclusionStatus && (
                                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  {st.exclusionStatus}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setExclusionModalStudent(st);
                                  setExclusionReason(
                                    `Reached ${st.absences} absences.`
                                  );
                                }}
                                className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700"
                              >
                                {t("studentAbsences.demandExclusion")}
                              </button>
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                              {t("studentAbsences.safe")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Demand Exclusion Modal */}
      {exclusionModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">
              {t("studentAbsences.modalTitle")}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {t("studentAbsences.modalHint")}{" "}
              <span className="font-semibold text-slate-800">
                {exclusionModalStudent.name} ({exclusionModalStudent.group})
              </span>
            </p>
            <form onSubmit={handleDemandExclusion} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {t("studentAbsences.reasonLabel")}
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder={t("studentAbsences.reasonPlaceholder")}
                  value={exclusionReason}
                  onChange={(e) => setExclusionReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setExclusionModalStudent(null);
                    setExclusionReason("");
                  }}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {tCommon("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingExclusion}
                  className="cursor-pointer rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                >
                  {isSubmittingExclusion
                    ? t("studentAbsences.submitting")
                    : t("studentAbsences.confirm")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
