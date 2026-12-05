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
  const [showPassword, setShowPassword] = useState(false);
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
        body: JSON.stringify({ email: normalizedEmail, password: pwd }),
      });
      const data = await res.json();
      if (!res.ok || !data?.user) {
        setError(data?.error || t("unrecognizedRole"));
        return;
      }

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
    <div className="relative grid min-h-screen grid-cols-1 bg-slate-50 dark:bg-slate-950 lg:grid-cols-12">
      {/* Left Hero Panel: Cinematic Animated UBMA Entrance + Centered Logo + Slogan */}
      <div className="relative flex min-h-[380px] flex-col justify-between overflow-hidden bg-slate-950 p-6 text-white sm:p-8 lg:col-span-7 lg:min-h-screen lg:p-12">
        {/* Cinematic Video-Style Moving Entrance Image */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ubma-entrance.jpg"
          alt={tBrand("universityName")}
          className="animate-cinematic-pan pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
        />

        {/* Subtle Moving Cinematic Light Sweep */}
        <div className="animate-light-sweep pointer-events-none absolute inset-y-0 start-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />

        {/* Rich Cinematic Vignette & Gradient Overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/65" />

        {/* Subtle Animated Ambient Glows */}
        <div className="animate-float-slow pointer-events-none absolute -start-16 top-20 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="animate-float-slow pointer-events-none absolute -end-16 bottom-24 h-72 w-72 rounded-full bg-red-500/15 blur-3xl" />

        {/* Top University Badge */}
        <div className="animate-fade-in-up relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/90 p-1.5 shadow-lg backdrop-blur-md">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/ubma-logo.png"
              alt="UBMA Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
              {tBrand("universityAcronym")}
            </p>
            <p className="text-sm font-semibold text-white/95 sm:text-base">
              {tBrand("universityName")}
            </p>
          </div>
        </div>

        {/* Centered Official UBMA Logo Medallion */}
        <div className="relative z-10 my-6 flex flex-col items-center justify-center lg:my-0">
          <div className="animate-float-slow relative flex items-center justify-center">
            <div className="animate-logo-halo pointer-events-none absolute h-44 w-44 rounded-full bg-gradient-to-tr from-emerald-400/35 via-white/30 to-red-400/35 blur-2xl sm:h-52 sm:w-52" />
            <div className="relative flex h-36 w-36 items-center justify-center rounded-full border-2 border-white/60 bg-white/92 p-4 shadow-2xl ring-8 ring-white/15 backdrop-blur-md sm:h-44 sm:w-44">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/ubma-logo.png"
                alt={tBrand("universityName")}
                className="h-full w-full object-contain drop-shadow-sm"
              />
            </div>
          </div>
        </div>

        {/* Bottom Glassmorphic Slogan Card */}
        <div className="animate-fade-in-up-delay relative z-10 max-w-xl rounded-3xl border border-white/15 bg-slate-950/60 p-5 shadow-2xl backdrop-blur-md lg:p-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            {tBrand("facultyLabel")}
          </div>

          <h2 className="mt-3 text-xl font-extrabold leading-snug tracking-tight text-white sm:text-2xl lg:text-3xl">
            &ldquo;{tBrand("universitySlogan")}&rdquo;
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-slate-200/90 sm:text-sm">
            {tBrand("portalSubtitle")}
          </p>

          <div className="mt-4 hidden flex-wrap gap-2 sm:flex">
            {[t("featureTimetable"), t("featureQr"), t("featureAi")].map((pill) => (
              <span
                key={pill}
                className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/90"
              >
                {pill}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right Panel: Modern Glassmorphic Login Form */}
      <div className="relative flex flex-col items-center justify-center px-5 py-10 sm:px-10 lg:col-span-5 lg:py-12">
        {/* Top-end Language & Theme Controls */}
        <div className="absolute end-5 top-5 flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>

        <div className="animate-fade-in-up w-full max-w-md pt-8 lg:pt-0">
          {/* Form Header */}
          <div className="mb-7">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              {tBrand("title")}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              {tBrand("portalTitle")}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {t("welcomeBack")}
            </p>
          </div>

          {/* Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-200/50 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  {t("emailLabel")}
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5 text-slate-400">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
                    </svg>
                  </span>
                  <input
                    id="email"
                    type="email"
                    dir="ltr"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("emailPlaceholder")}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2.5 pe-3.5 ps-10 text-start text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  {t("passwordLabel")}
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5 text-slate-400">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                    </svg>
                  </span>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("passwordPlaceholder")}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2.5 pe-10 ps-10 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 end-0 flex cursor-pointer items-center pe-3.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                      </svg>
                    ) : (
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 active:scale-[0.99] disabled:opacity-60"
              >
                {submitting ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : null}
                <span>{submitting ? "..." : t("signIn")}</span>
              </button>
            </form>

            {/* Quick Demo Role Switcher */}
            <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
              <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t("quickDemo")}
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemoAccount("n1@pui.edu")}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {t("n1Head")}
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount("teacher@pui.edu")}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {t("teacher")}
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount("student@pui.edu")}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {t("student")}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemoAccount("dean@pui.edu", true)}
                  className="cursor-pointer rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-xs font-semibold text-amber-800 transition hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                >
                  {t("dean")}
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount("n3@pui.edu", true)}
                  className="cursor-pointer rounded-xl border border-purple-200 bg-purple-50/80 px-2.5 py-2 text-xs font-semibold text-purple-800 transition hover:-translate-y-0.5 hover:border-purple-300 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200"
                >
                  {t("rectorate")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
