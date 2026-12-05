"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { SimpleMarkdown } from "@/components/SimpleMarkdown";

function normalizeRoleKey(rawRole) {
  const r = String(rawRole || "").trim().toUpperCase();
  if (r === "STUDENT" || r === "A1") return "STUDENT";
  if (r === "TEACHER" || r === "A2") return "TEACHER";
  if (r === "N1") return "N1";
  if (r === "N2" || r === "DEAN") return "N2";
  if (r === "N3" || r === "RECTORATE") return "N3";
  return "STUDENT";
}

function getStorageKey(roleKey) {
  return `pui_assistant_history_${roleKey}_v1`;
}

export function AssistantChat({
  role,
  variant = "widget",
  onClose,
  messages,
  setMessages,
}) {
  const t = useTranslations("StudentAssistant");
  const locale = useLocale();
  const roleKey = normalizeRoleKey(role);

  const welcomeText = t(`roles.${roleKey}.welcome`);
  const roleBadge = t(`roles.${roleKey}.badge`);
  const rawChips = t.raw(`roles.${roleKey}.chips`);
  const quickChips = Array.isArray(rawChips) ? rawChips : [];

  const [internalMessages, setInternalMessages] = useState(() => [
    {
      id: "welcome",
      role: "assistant",
      content: welcomeText,
      toolsUsed: [],
      sources: [],
    },
  ]);

  const activeMessages = messages ?? internalMessages;
  const updateMessages = setMessages ?? setInternalMessages;

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState(null);
  const bottomRef = useRef(null);
  const msgIdRef = useRef(1);

  // Restore sessionStorage when uncontrolled (page variant)
  useEffect(() => {
    if (messages !== undefined) return;
    const key = getStorageKey(roleKey);
    const timer = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setInternalMessages(parsed);
          }
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [messages, roleKey]);

  useEffect(() => {
    const key = getStorageKey(roleKey);
    try {
      sessionStorage.setItem(key, JSON.stringify(activeMessages.slice(-20)));
    } catch {
      // ignore storage quota errors
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessages, sending, roleKey]);

  const sendMessage = async (textToSend, isRetry = false) => {
    const trimmed = String(textToSend || "").trim();
    if (!trimmed || sending) return;

    setErrorText("");
    setLastFailedPrompt(null);

    msgIdRef.current += 1;
    const userMsg = {
      id: `user-${msgIdRef.current}`,
      role: "user",
      content: trimmed,
    };

    const nextMessages = isRetry ? activeMessages : [...activeMessages, userMsg];
    if (!isRetry) {
      updateMessages(nextMessages);
      setInput("");
    }

    setSending(true);
    try {
      const apiMessages = nextMessages
        .filter((m) => m.id !== "welcome")
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": localStorage.getItem("pui_role") || roleKey,
          "x-user-email": localStorage.getItem("pui_email") || "",
        },
        body: JSON.stringify({ messages: apiMessages, locale }),
      });

      const data = await res.json();
      if (!res.ok) {
        const knownCodes = [
          "LLM_AUTH",
          "LLM_CREDITS",
          "LLM_MODEL",
          "LLM_QUOTA",
          "TOOL_ERROR",
          "ASSISTANT_UNAVAILABLE",
        ];
        const msg =
          data?.error && knownCodes.includes(data.error)
            ? t(`errors.${data.error}`)
            : t("unavailableError");
        setErrorText(msg);
        setLastFailedPrompt(trimmed);
        return;
      }

      msgIdRef.current += 1;
      const assistantId = `assistant-${msgIdRef.current}`;
      updateMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content: data.reply || "",
          toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch {
      setErrorText(t("unavailableError"));
      setLastFailedPrompt(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleClear = () => {
    const reset = [
      {
        id: "welcome",
        role: "assistant",
        content: welcomeText,
        toolsUsed: [],
        sources: [],
      },
    ];
    updateMessages(reset);
    setErrorText("");
    setLastFailedPrompt(null);
    try {
      sessionStorage.removeItem(getStorageKey(roleKey));
    } catch {
      // ignore
    }
  };

  const isWidget = variant === "widget";

  return (
    <div
      className={`flex flex-col overflow-hidden bg-white dark:bg-slate-900 ${
        isWidget
          ? "h-full w-full rounded-2xl border border-slate-200 shadow-2xl dark:border-slate-700"
          : "h-[calc(100vh-8rem)] rounded-2xl border border-slate-200 shadow-xs dark:border-slate-800"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-indigo-600 px-4 py-3 text-white dark:border-slate-800 dark:bg-indigo-700">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <svg
              className="h-4 w-4 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z"
              />
            </svg>
            <h2 className="truncate text-sm font-bold">{t("title")}</h2>
          </div>
          <p className="truncate text-[11px] text-indigo-100">{roleBadge}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleClear}
            title={t("clearChat")}
            className="cursor-pointer rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/25"
          >
            {t("clearChat")}
          </button>
          {isWidget && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("closeWidget")}
              className="cursor-pointer rounded-lg p-1 text-white/90 transition hover:bg-white/20 hover:text-white"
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
                  d="M6 18 18 6M6 6l12 12"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Quick Question Chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
        {quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(chip)}
            className="cursor-pointer rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800/80 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {activeMessages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                  isUser
                    ? "whitespace-pre-wrap bg-indigo-600 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-100"
                }`}
              >
                {isUser ? msg.content : <SimpleMarkdown content={msg.content} />}
              </div>

              {!isUser &&
                ((msg.toolsUsed && msg.toolsUsed.length > 0) ||
                  (msg.sources && msg.sources.length > 0)) && (
                  <div className="mt-1 flex max-w-[88%] flex-wrap items-center gap-1">
                    {msg.toolsUsed?.map((tool, idx) => (
                      <span
                        key={`${tool.name}-${idx}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            tool.ok ? "bg-emerald-500" : "bg-red-500"
                          }`}
                        />
                        {tool.name}
                      </span>
                    ))}

                    {msg.sources?.map((src, idx) => (
                      <span
                        key={`${src.title}-${src.section}-${idx}`}
                        className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                      >
                        {src.title} — {src.section}
                      </span>
                    ))}
                  </div>
                )}
            </div>
          );
        })}

        {sending && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              {t("typing")}
            </div>
          </div>
        )}

        {errorText && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <span>{errorText}</span>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={() => sendMessage(lastFailedPrompt, true)}
                className="cursor-pointer rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-red-700"
              >
                {t("retry")}
              </button>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            maxLength={1000}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t("placeholder")}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:text-sm"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex cursor-pointer items-center rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            {t("send")}
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500">
          {t("readOnlyHint")}
        </p>
      </form>
    </div>
  );
}

export function AssistantWidget({ role }) {
  const t = useTranslations("StudentAssistant");
  const pathname = usePathname();
  const roleKey = normalizeRoleKey(role);
  const welcomeText = t(`roles.${roleKey}.welcome`);

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(() => [
    {
      id: "welcome",
      role: "assistant",
      content: welcomeText,
      toolsUsed: [],
      sources: [],
    },
  ]);

  // Restore conversation from sessionStorage on mount / role change
  useEffect(() => {
    const key = getStorageKey(roleKey);
    const timer = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const refreshed = parsed.map((m) =>
              m.id === "welcome" ? { ...m, content: welcomeText } : m
            );
            setMessages(refreshed);
            return;
          }
        }
      } catch {
        // ignore storage errors
      }
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: welcomeText,
          toolsUsed: [],
          sources: [],
        },
      ]);
    }, 0);
    return () => clearTimeout(timer);
  }, [roleKey, welcomeText]);

  // Hide floating widget on the dedicated full-page student assistant route to avoid duplication
  if (pathname && pathname.endsWith("/dashboard/student/assistant")) {
    return null;
  }

  return (
    <div className="no-print">
      {/* Floating Chat Panel (z-40: above page content, below z-50 modals) */}
      {isOpen && (
        <div className="fixed inset-3 z-40 sm:inset-auto sm:bottom-20 sm:end-5 sm:h-[560px] sm:w-[380px]">
          <AssistantChat
            role={roleKey}
            variant="widget"
            onClose={() => setIsOpen(false)}
            messages={messages}
            setMessages={setMessages}
          />
        </div>
      )}

      {/* Floating Bottom-Right Round Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? t("closeWidget") : t("openWidget")}
        title={isOpen ? t("closeWidget") : t("openWidget")}
        className="fixed bottom-5 end-5 z-40 flex h-13 w-13 cursor-pointer items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg ring-4 ring-indigo-500/20 transition hover:scale-105 hover:bg-indigo-700 focus:outline-none focus:ring-indigo-500/40"
      >
        {isOpen ? (
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18 18 6M6 6l12 12"
            />
          </svg>
        ) : (
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.9}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456Z"
            />
          </svg>
        )}
      </button>
    </div>
  );
}
