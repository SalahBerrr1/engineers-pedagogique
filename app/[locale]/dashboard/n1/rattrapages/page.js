"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";

const STATUS_STYLES = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REJECTED: "border-red-200 bg-red-50 text-red-700",
};

export default function N1RattrapagesPage() {
  const t = useTranslations("Rattrapage");

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [processingId, setProcessingId] = useState(null);

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  const fetchRequests = useCallback(async () => {
    try {
      const res = await fetch("/api/rattrapages", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("loadRequestsError"));
      }
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || t("loadRequestsError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    fetch("/api/rattrapages", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t("loadRequestsError"));
        return Array.isArray(data) ? data : [];
      })
      .then((data) => {
        if (active) setRequests(data);
      })
      .catch((err) => {
        if (active) toast.error(err.message || t("loadRequestsError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [t]);

  const counts = useMemo(() => {
    const c = { ALL: requests.length, PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const r of requests) {
      if (c[r.status] !== undefined) c[r.status] += 1;
    }
    return c;
  }, [requests]);

  const filteredRequests = useMemo(() => {
    if (filter === "ALL") return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const handleDecision = async (id, status, decisionReason = "") => {
    setProcessingId(id);
    try {
      const res = await fetch(`/api/rattrapages/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          decisionReason: decisionReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("decisionError"));
      }
      toast.success(
        status === "APPROVED" ? t("approveSuccess") : t("rejectSuccess")
      );
      setRejectTarget(null);
      setRejectReason("");
      await fetchRequests();
    } catch (err) {
      toast.error(err.message || t("decisionError"));
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("n1Title")}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t("n1Subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            fetchRequests();
          }}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {t("refresh")}
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {["ALL", "PENDING", "APPROVED", "REJECTED"].map((tab) => {
          const active = filter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <span>{t(`filter_${tab}`)}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {counts[tab]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Requests Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {t("loading")}
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            {t("n1Empty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3.5">{t("teacher")}</th>
                  <th className="px-6 py-3.5">{t("module")}</th>
                  <th className="px-6 py-3.5">{t("schedule")}</th>
                  <th className="px-6 py-3.5">{t("room")}</th>
                  <th className="px-6 py-3.5">{t("note")}</th>
                  <th className="px-6 py-3.5">{t("status")}</th>
                  <th className="px-6 py-3.5 text-end">{t("actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {filteredRequests.map((req) => {
                  const isPending = req.status === "PENDING";
                  const isBusy = processingId === req.id;
                  return (
                    <tr
                      key={req.id}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {req.teacher?.name || `Teacher #${req.teacherId}`}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {req.teacher?.email || ""}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {req.module?.name || `Module #${req.moduleId}`}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {req.type} · {req.group?.name || t("allGroups")}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {req.day}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {req.time}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {req.room?.code || "—"}
                        </div>
                        {req.room && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {req.room.type} · {req.room.capacity} {t("seats")}
                          </div>
                        )}
                      </td>
                      <td className="max-w-xs px-6 py-4 text-xs text-slate-600 dark:text-slate-400">
                        <div>{req.reason || "—"}</div>
                        {req.decisionReason && (
                          <div className="mt-1 font-medium text-slate-700 dark:text-slate-300">
                            {t("decisionNote")}: {req.decisionReason}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_STYLES[req.status] || STATUS_STYLES.PENDING
                          }`}
                        >
                          {t(`status_${req.status}`)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-end">
                        {isPending ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDecision(req.id, "APPROVED")}
                              className="cursor-pointer rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {isBusy ? "..." : t("approve")}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectTarget(req);
                                setRejectReason("");
                              }}
                              className="cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                            >
                              {t("reject")}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {req.decidedBy?.name ? `${t("decidedBy")} ${req.decidedBy.name}` : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t("rejectModalTitle")}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {rejectTarget.teacher?.name} · {rejectTarget.module?.name} ({rejectTarget.day},{" "}
              {rejectTarget.time})
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDecision(rejectTarget.id, "REJECTED", rejectReason);
              }}
              className="mt-4 space-y-4"
            >
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={t("rejectReasonPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectReason("");
                  }}
                  className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={processingId === rejectTarget.id}
                  className="cursor-pointer rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {processingId === rejectTarget.id ? "..." : t("confirmReject")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
