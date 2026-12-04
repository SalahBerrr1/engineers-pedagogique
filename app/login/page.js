"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const completeLogin = (rawEmail) => {
    const normalizedEmail = rawEmail.trim().toLowerCase();
    let role = null;
    let redirectPath = "";

    if (normalizedEmail.includes("dean") || normalizedEmail.includes("n2")) {
      role = "N2";
      redirectPath = "/dashboard/dean";
    } else if (
      normalizedEmail.includes("n3") ||
      normalizedEmail.includes("rectorate")
    ) {
      role = "N3";
      redirectPath = "/dashboard/rectorate";
    } else if (normalizedEmail.includes("n1")) {
      role = "N1";
      redirectPath = "/dashboard/n1";
    } else if (normalizedEmail.includes("teacher")) {
      role = "TEACHER";
      redirectPath = "/dashboard/teacher";
    } else if (normalizedEmail.includes("student")) {
      role = "STUDENT";
      redirectPath = "/dashboard/student";
    }

    if (!role) {
      setError(
        "Unrecognized role. Use an email containing 'n1', 'n2'/'dean', 'n3', 'teacher', or 'student'."
      );
      return;
    }

    localStorage.setItem(
      "pui_token",
      `mock-jwt-token-${role.toLowerCase()}-${Date.now()}`
    );
    localStorage.setItem("pui_role", role);
    localStorage.setItem("pui_email", normalizedEmail);

    router.push(redirectPath);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError("Please enter both email and password.");
      return;
    }

    completeLogin(normalizedEmail);
  };

  const fillDemoAccount = (demoEmail, autoLogin = false) => {
    setEmail(demoEmail);
    setPassword("password123");
    setError("");
    if (autoLogin) {
      completeLogin(demoEmail);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/60 to-slate-100 px-4 py-12">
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            PUI — Pédagogie Portal
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Sign in to access your university timetable, attendance, and resources
          </p>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                University Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. n1@pui.edu, teacher@pui.edu, student@pui.edu"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter any password"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <button
              type="submit"
              className="w-full cursor-pointer rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 active:scale-[0.99]"
            >
              Sign In
            </button>
          </form>

          {/* Quick Demo Role Switcher */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-3 text-center text-xs font-medium uppercase tracking-wider text-slate-400">
              Quick Demo Credentials
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemoAccount("n1@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                N1 Head
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("teacher@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                Teacher
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("student@pui.edu")}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                Student
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemoAccount("dean@pui.edu", true)}
                className="cursor-pointer rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs font-semibold text-amber-800 transition hover:border-amber-300 hover:bg-amber-100"
              >
                Dean (N2)
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount("n3@pui.edu", true)}
                className="cursor-pointer rounded-lg border border-purple-200 bg-purple-50/70 px-2.5 py-2 text-xs font-semibold text-purple-800 transition hover:border-purple-300 hover:bg-purple-100"
              >
                Rectorate (N3)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
