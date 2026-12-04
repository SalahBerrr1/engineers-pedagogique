"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import EmailsOutboxPage from "@/app/dashboard/emails/page";

export default function N1EmailsPage() {
  const [teacherAbsencesToday, setTeacherAbsencesToday] = useState([]);

  useEffect(() => {
    let active = true;
    fetch("/api/attendance/auto-detect", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const newlyDetected = Array.isArray(data.detectedAbsences)
          ? data.detectedAbsences
          : [];
        const todayAbsent = Array.isArray(data.todayAbsentSessions)
          ? data.todayAbsentSessions
          : [];
        setTeacherAbsencesToday(todayAbsent);
        if (newlyDetected.length > 0) {
          toast.error(`${newlyDetected.length} teacher absence(s) detected!`);
        }
      })
      .catch(() => {
        // Ignore transient auto-detect errors
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {teacherAbsencesToday.length > 0 && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900 shadow-sm">
          <div className="flex items-start gap-3">
            <svg
              className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
              />
            </svg>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-red-800">
                RG-14 Alert: {teacherAbsencesToday.length} Teacher Absence(s) Detected Today
              </h3>
              <ul className="mt-1.5 space-y-1 text-xs text-red-700">
                {teacherAbsencesToday.map((item) => (
                  <li key={item.id}>
                    <strong>{item.teacherName}</strong> missed the 15-minute roll call window for{" "}
                    <strong>{item.moduleName}</strong> ({item.time} · {item.roomCode}).
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <EmailsOutboxPage />
    </div>
  );
}
