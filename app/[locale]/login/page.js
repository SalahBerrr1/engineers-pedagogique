"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Login");
  const tBrand = useTranslations("Brand");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const getRoleRedirectPath = (role) => {
    const normalized = String(role || "").toUpperCase();
    if (normalized === "N2" || normalized === "DEAN") return "/dashboard/dean";
    if (normalized === "N3" || normalized === "RECTORATE") return "/dashboard/rectorate";
    if (normalized === "N1") return "/dashboard/n1";
    if (normalized === "TEACHER" || normalized === "A2") return "/dashboard/teacher";
    if (normalized === "STUDENT" || normalized === "A1") return "/dashboard/student";
    return "/dashboard/student";
  };

  const authenticate = async (rawEmail, rawPassword) => {
    const normalizedEmail = String(rawEmail || "").trim().toLowerCase();
    const pwd = String(rawPassword || "");
    if (!normalizedEmail || !pwd) {
      setError(t("missingCredentials"));
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password: pwd }) });
      const data = await res.json();
      if (!res.ok || !data?.user) {
        setError(data?.error || t("unrecognizedRole"));
        return;
      }

      // Cache display-only info in localStorage (authorization always uses HttpOnly pui_session cookie)
      try {
        localStorage.setItem("pui_role", data.user.role);
        localStorage.setItem("pui_email", data.user.email);
        localStorage.removeItem("pui_token");
      } catch {
        // ignore storage errors
      }

      router.push(`/${locale}${getRoleRedirectPath(data.user.role)}`);
    } catch {
      setError("Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    authenticate(email, password);
  };

  const fillDemoAccount = (demoEmail, autoLogin = false) => {
    setEmail(demoEmail);
    setPassword("password123");
    setError("");
    if (autoLogin) {
      authenticate(demoEmail, "password123");
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/60 to-slate-100 px-4 py-12 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      {/* Top-end Language & Theme Controls */}
      <div className="absolute end-4 top-4 flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/25">
            <svg
              className="h-7 w-7"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tBrand("portalTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {tBrand("portalSubtitle")}
          </p>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {t("emailLabel")}
              </label>
              <input
                id="email"
                type="email"
                dir="ltr"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("emailPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-start text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {t("passwordLabel")}
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("passwordPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full cursor-pointer rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? "..." : t("signIn")}
            </button>
          </form>

          {/* Quick Demo Role Switcher */}
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <p className="mb-3 text-center text-xs font-medium uppercase tracking-wider text-slate-400">
              {t("quickDemo")}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemoAccount("n1@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t("n1Head")}
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("teacher@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t("teacher")}
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("student@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t("student")}
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemoAccount("dean@pui.edu", true)}
                className="cursor-pointer rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs font-semibold text-amber-800 transition hover:border-amber-300 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {t("dean")}
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("n3@pui.edu", true)}
                className="cursor-pointer rounded-lg border border-purple-200 bg-purple-50/70 px-2.5 py-2 text-xs font-semibold text-purple-800 transition hover:border-purple-300 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200"
              >
                {t("rectorate")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
