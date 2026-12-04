"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const role = localStorage.getItem("pui_role");
    if (role === "N1") {
      router.replace("/dashboard/n1");
    } else if (role === "TEACHER") {
      router.replace("/dashboard/teacher");
    } else if (role === "STUDENT") {
      router.replace("/dashboard/student");
    } else {
      router.replace("/login");
    }
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        <p className="text-sm font-medium text-slate-600">Loading PUI Pédagogie...</p>
      </div>
    </div>
  );
}
