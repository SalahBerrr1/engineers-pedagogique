"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  const locale = useLocale();

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const role = String(data?.user?.role || "").toUpperCase();
        if (role === "N1") {
          router.replace(`/${locale}/dashboard/n1`);
        } else if (role === "TEACHER") {
          router.replace(`/${locale}/dashboard/teacher`);
        } else if (role === "STUDENT") {
          router.replace(`/${locale}/dashboard/student`);
        } else if (role === "DEAN" || role === "N2") {
          router.replace(`/${locale}/dashboard/dean`);
        } else if (role === "N3") {
          router.replace(`/${locale}/dashboard/rectorate`);
        } else {
          router.replace(`/${locale}/login`);
        }
      })
      .catch(() => {
        router.replace(`/${locale}/login`);
      });
  }, [router, locale]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="flex flex-col items-center gap-3">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Loading PUI Pédagogie...
        </p>
      </div>
    </div>
  );
}
