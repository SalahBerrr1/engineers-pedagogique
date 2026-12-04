"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function N1EmailsPage() {
  const [emails, setEmails] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadEmails = async () => {
    const res = await fetch("/api/emails");
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to load email outbox.");
    }
    return Array.isArray(data) ? data : [];
  };

  useEffect(() => {
    let active = true;
    loadEmails()
      .then((data) => {
        if (active) setEmails(data);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load email outbox.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const data = await loadEmails();
      setEmails(data);
      toast.success("Email outbox refreshed.");
    } catch (err) {
      toast.error(err.message || "Refresh failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-xs font-semibold text-blue-700">
            Simulated SMTP Outbox
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Email Outbox
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            View all system-generated notifications, including RG-14 teacher absence alerts, justification decisions, and exclusion notices.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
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
              d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"
            />
          </svg>
          Refresh Outbox
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          Loading sent emails...
        </div>
      ) : emails.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 shadow-sm">
          Your outbox is empty. No notifications have been sent yet.
        </div>
      ) : (
        <div className="space-y-3">
          {emails.map((mail) => (
            <div
              key={mail.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    System Email
                  </span>
                  <h2 className="text-base font-bold text-slate-900">
                    {mail.subject}
                  </h2>
                </div>
                <span className="shrink-0 text-xs font-medium text-slate-400">
                  {new Date(mail.sentAt).toLocaleString()}
                </span>
              </div>

              <p className="mt-1.5 text-xs font-semibold text-blue-700">
                To: {mail.to}
              </p>

              <p className="mt-3 whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-700">
                {mail.body}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
