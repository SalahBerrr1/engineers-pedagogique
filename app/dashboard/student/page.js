"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

const STUDENT_TIMETABLE = [
  {
    id: 1,
    module: "Distributed Systems",
    type: "CM",
    teacher: "Prof. Nadia Benali",
    room: "Amphi A",
    day: "Monday",
    time: "08:00 - 09:30",
    status: "PUBLISHED",
  },
  {
    id: 2,
    module: "Algorithms & Data Structures",
    type: "TD",
    teacher: "Dr. Amine Alami",
    room: "Salle 1",
    day: "Tuesday",
    time: "10:00 - 11:30",
    status: "PUBLISHED",
  },
];

const STATUS_STYLES = {
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Validated: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function StudentDashboardPage() {
  const [resources, setResources] = useState([]);
  const [loadingResources, setLoadingResources] = useState(true);

  useEffect(() => {
    let active = true;
    const email = localStorage.getItem("pui_email") || "student@pui.edu";

    fetch(`/api/resources?role=STUDENT&email=${encodeURIComponent(email)}`, {
      headers: {
        "x-user-role": "STUDENT",
        "x-user-email": email,
      },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load course materials.");
        }
        setResources(data.resources || []);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load course materials.");
      })
      .finally(() => {
        if (active) setLoadingResources(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleScanQr = () => {
    toast("Open your phone camera to scan your teacher's QR code.");
  };

  const handleDownload = async (resource) => {
    try {
      const email = localStorage.getItem("pui_email") || "student@pui.edu";
      const res = await fetch(
        `/api/resources/${resource.id}/download?role=STUDENT&email=${encodeURIComponent(email)}`,
        {
          headers: {
            "x-user-role": "STUDENT",
            "x-user-email": email,
          },
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Download failed (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = resource.fileName || `${resource.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${resource.fileName || resource.title}`);
    } catch (err) {
      toast.error(err.message || "Download denied.");
    }
  };

  return (
    <div className="space-y-8">
      {/* Header + Mobile-first QR Scanner CTA */}
      <div className="flex flex-col gap-4 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-600 to-blue-700 p-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-blue-50">
            Student Portal · Computer Engineering
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            Student Portal
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            View your weekly timetable, check in with QR attendance, and download course materials.
          </p>
        </div>

        <button
          id="attendance"
          type="button"
          onClick={handleScanQr}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-md transition hover:bg-blue-50 active:scale-[0.99] sm:w-auto"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z" />
          </svg>
          Scan Attendance QR Code
        </button>
      </div>

      {/* Read-only Timetable View */}
      <section
        id="timetable"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            My Group Timetable
          </h2>
          <p className="text-sm text-slate-500">
            Read-only schedule for the current week
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Module</th>
                <th className="px-6 py-3.5">Teacher</th>
                <th className="px-6 py-3.5">Room</th>
                <th className="px-6 py-3.5">Day</th>
                <th className="px-6 py-3.5">Time</th>
                <th className="px-6 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {STUDENT_TIMETABLE.map((item) => (
                <tr key={item.id} className="transition hover:bg-slate-50/70">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-slate-900">{item.module}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{item.type}</div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                    {item.teacher}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                    {item.room}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                    {item.day}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                    {item.time}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_STYLES[item.status] || STATUS_STYLES.Pending
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Course Materials Section */}
      <section
        id="resources"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Course Materials
          </h2>
          <p className="text-sm text-slate-500">
            Protected lecture notes, TD sheets, and lab guides for your enrolled modules
          </p>
        </div>

        {loadingResources ? (
          <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading course materials...
          </div>
        ) : resources.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No course materials available for your group yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {resources.map((resource) => (
              <div
                key={resource.id}
                className="flex flex-col gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                    </svg>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{resource.title}</p>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                        v{resource.version}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {resource.type}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {resource.module?.name} · {resource.fileName} ·{" "}
                      {Math.max(1, Math.round((resource.fileSize || 0) / 1024))} KB
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownload(resource)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 sm:w-auto"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                  </svg>
                  Download
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
