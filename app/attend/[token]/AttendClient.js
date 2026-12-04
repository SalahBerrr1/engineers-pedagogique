"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

export default function AttendClient() {
  const params = useParams();
  const token = params?.token ? String(params.token) : "";

  const [status, setStatus] = useState("loading");
  const [moduleName, setModuleName] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!token) return;
    let active = true;

    const storedEmail = localStorage.getItem("pui_email") || "";

    fetch("/api/attendance/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        email: storedEmail,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setStatus("error");
          setErrorMessage(data.error || "Unable to verify QR code.");
          return;
        }
        setStatus("success");
        setModuleName(data.moduleName || "Class Session");
      })
      .catch(() => {
        if (active) {
          setStatus("error");
          setErrorMessage("Network error while recording attendance.");
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg">
        {status === "loading" && (
          <div className="flex flex-col items-center py-8">
            <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            <h1 className="text-lg font-bold text-slate-900">
              Verifying QR Code...
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Checking session token <span className="font-mono">{token}</span>
            </p>
          </div>
        )}

        {status === "success" && (
          <div className="flex flex-col items-center py-6">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <svg className="h-11 w-11" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Attendance Recorded: {moduleName}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Your presence has been verified via QR check-in.
            </p>
            <Link
              href="/dashboard/student"
              className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              Back to Student Portal
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className="flex flex-col items-center py-6">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-red-100 text-red-600">
              <svg className="h-11 w-11" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-red-700">
              {errorMessage}
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              If this issue persists, ask your teacher to mark you manually or sign in as a student.
            </p>
            <div className="mt-6 flex w-full flex-col gap-2">
              <Link
                href="/login"
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Go to Login
              </Link>
              <Link
                href="/dashboard/student"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Student Portal
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
