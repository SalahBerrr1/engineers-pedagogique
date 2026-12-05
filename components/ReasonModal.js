"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

export function ReasonModal({
  open,
  title,
  description,
  onCancel,
  onConfirm,
  submitting = false,
}) {
  const t = useTranslations("AuditLog");
  const [reason, setReason] = useState("");

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) return;
    onConfirm(trimmed);
    setReason("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          {title || t("reasonModalTitle")}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {description || t("reasonModalHint")}
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("reasonPlaceholder")}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setReason("");
                onCancel();
              }}
              className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim()}
              className="cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t("confirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
