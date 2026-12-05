"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { formatDateTime } from "@/lib/format";

export default function EmailsOutboxPage() {
  const locale = useLocale();
  const tNav = useTranslations("Navigation");
  const tCommon = useTranslations("Common");
  const [emails, setEmails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState(null);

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
        if (active) {
          setEmails(data);
          if (data.length > 0) setSelectedEmail(data[0]);
        }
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
      if (data.length > 0 && !selectedEmail) {
        setSelectedEmail(data[0]);
      }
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
            {tNav("emailOutbox")}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Audit all automated absence alerts, justification decisions, and Rectorate exclusion notices.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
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
          {tCommon("refresh")}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          Loading sent emails...
        </div>
      ) : emails.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 shadow-sm">
          No emails have been sent yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Email List */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-5">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Sent Messages ({emails.length})
            </div>
            <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto">
              {emails.map((mail) => {
                const isSelected = selectedEmail?.id === mail.id;
                return (
                  <button
                    key={mail.id}
                    type="button"
                    onClick={() => setSelectedEmail(mail)}
                    className={`w-full cursor-pointer px-4 py-3.5 text-start transition ${
                      isSelected ? "bg-blue-50/80" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="truncate text-xs font-semibold text-blue-700">
                        {mail.to}
                      </span>
                      <span dir="ltr" className="shrink-0 text-[11px] text-slate-400">
                        {formatDateTime(mail.sentAt, locale)}
                      </span>
                    </div>
                    <p dir="auto" className="mt-1 truncate text-sm font-semibold text-slate-900">
                      {mail.subject}
                    </p>
                    <p dir="auto" className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                      {mail.body}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Email Detail Pane */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
            {selectedEmail ? (
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-4">
                  <h2 dir="auto" className="text-lg font-bold text-slate-900">
                    {selectedEmail.subject}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span dir="ltr" className="font-medium text-slate-700">
                      {selectedEmail.to}
                    </span>
                    <span dir="ltr">
                      {formatDateTime(selectedEmail.sentAt, locale)}
                    </span>
                  </div>
                </div>
                <div dir="auto" className="whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50/60 p-4 text-sm leading-relaxed text-slate-700">
                  {selectedEmail.body}
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center py-12 text-sm text-slate-400">
                Select an email to read its contents.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
