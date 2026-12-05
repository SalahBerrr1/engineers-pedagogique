"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AttendanceExportButtons } from "@/components/AttendanceExportButtons";

export default function TeacherAttendanceHistoryPage() {
  const [sessions, setSessions] = useState([]);
  const [teacherName, setTeacherName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const email = localStorage.getItem("pui_email") || "teacher@pui.edu";

    fetch("/api/attendance/history", {
      headers: {
      } })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load attendance history.");
        }
        setTeacherName(data.teacherName || "");
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      })
      .catch((err) => {
        if (active) {
          toast.error(err.message || "Unable to load attendance history.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const escapeCsvCell = (value) => {
    const str = String(value ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const exportToCSV = () => {
    if (sessions.length === 0) return;

    const header = [
      "Day / Date",
      "Module",
      "Time",
      "Room",
      "Present Count",
      "Absent Count",
    ];
    const rows = sessions.map((s) => [
      s.attendanceDate
        ? `${s.day} (${new Date(s.attendanceDate).toLocaleDateString()})`
        : s.day,
      `${s.moduleName} (${s.type})`,
      s.time,
      s.roomCode,
      s.presentCount,
      s.absentCount,
    ]);

    const csvContent = [header, ...rows]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\r\n");

    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `Attendance_History_${dateStr}.csv`;

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${fileName}`);
  };

  const handleDownloadPdf = () => {
    if (sessions.length === 0) return;
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review past published sessions and student attendance totals.
          </p>
        </div>
      </div>

      <section
        id="attendance-export"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        {/* Print-only Header */}
        <div className="hidden border-b border-slate-200 px-6 py-4 print:block">
          <h2 className="text-xl font-bold text-slate-900">
            Teacher Attendance History Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Teacher: {teacherName || "Faculty Member"} · Printed:{" "}
            {new Date().toLocaleDateString()}
          </p>
        </div>

        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Past Sessions ({sessions.length})
            </h2>
            <p className="no-print text-xs text-slate-500">
              Completed classes with recorded Present and Absent counts.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={sessions.length === 0}
              onClick={exportToCSV}
              className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Export to Excel
            </button>
            <button
              type="button"
              disabled={sessions.length === 0}
              onClick={handleDownloadPdf}
              className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Download PDF
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading attendance history...
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No past published attendance sessions found yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Date / Day</th>
                  <th className="px-6 py-3.5">Module</th>
                  <th className="px-6 py-3.5">Time</th>
                  <th className="px-6 py-3.5">Room</th>
                  <th className="px-6 py-3.5">Present Count</th>
                  <th className="px-6 py-3.5">Absent Count</th>
                  <th className="no-print px-6 py-3.5 text-end">Export PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {sessions.map((item) => (
                  <tr key={item.id} className="transition hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-800">
                      <div>{item.day}</div>
                      {item.attendanceDate && (
                        <div className="text-xs text-slate-500">
                          {new Date(item.attendanceDate).toLocaleDateString()}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900">
                        {item.moduleName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.type} · {item.groupName}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                      {item.time}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                      {item.roomCode}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {item.presentCount} Present
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                        {item.absentCount} Absent
                      </span>
                    </td>
                    <td className="no-print whitespace-nowrap px-6 py-4 text-end">
                      <AttendanceExportButtons sessionId={item.id} compact />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
