"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

const STATUS_STYLES = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  APPROVED: "bg-red-50 text-red-700 border-red-200",
  REJECTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export default function RectorateDashboardPage() {
  const [exclusions, setExclusions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);

  const loadExclusions = async () => {
    const email = localStorage.getItem("pui_email") || "rectorate@pui.edu";
    const role = localStorage.getItem("pui_role") || "N3";
    const res = await fetch("/api/exclusions", {
      headers: {
        "x-user-role": role,
        "x-user-email": email,
      },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to load exclusion requests.");
    }
    return Array.isArray(data) ? data : [];
  };

  useEffect(() => {
    let active = true;
    loadExclusions()
      .then((data) => {
        if (active) setExclusions(data);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load exclusions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDecision = async (id, status) => {
    setProcessingId(id);
    try {
      const email = localStorage.getItem("pui_email") || "rectorate@pui.edu";
      const role = localStorage.getItem("pui_role") || "N3";
      const res = await fetch(`/api/exclusions/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": role,
          "x-user-email": email,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update exclusion request.");
      }
      toast.success(
        status === "APPROVED"
          ? "Exclusion approved and official notification sent."
          : "Exclusion request rejected."
      );
      const updated = await loadExclusions();
      setExclusions(updated);
    } catch (err) {
      toast.error(err.message || "Decision failed.");
    } finally {
      setProcessingId(null);
    }
  };

  const pendingCount = exclusions.filter((e) => e.status === "PENDING").length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-3 py-0.5 text-xs font-semibold text-purple-700">
            Rectorate (N3) · Academic Governance
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Student Exclusion Requests
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review escalated absence threshold violations and issue final Rectorate decisions.
          </p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-right">
          <p className="text-xs font-medium text-amber-700">Pending Review</p>
          <p className="text-2xl font-bold text-amber-900">{pendingCount}</p>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Escalated Cases
          </h2>
          <p className="text-sm text-slate-500">
            Approving an exclusion sends an official notice to the student&apos;s Email Outbox.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading exclusion requests...
          </div>
        ) : exclusions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No exclusion requests have been escalated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Student</th>
                  <th className="px-6 py-3.5">Group</th>
                  <th className="px-6 py-3.5">Reason</th>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {exclusions.map((item) => (
                  <tr key={item.id} className="transition hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900">
                        {item.student?.name || "Unknown Student"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.student?.email}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                      {item.student?.group?.name || "—"}
                    </td>
                    <td className="max-w-xs px-6 py-4 text-slate-700">
                      {item.reason}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_STYLES[item.status] || STATUS_STYLES.PENDING
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right">
                      {item.status === "PENDING" ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={() => handleDecision(item.id, "APPROVED")}
                            className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                          >
                            Approve Exclusion
                          </button>
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={() => handleDecision(item.id, "REJECTED")}
                            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            Reject Exclusion
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Decision recorded
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
