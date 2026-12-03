"use client";

import { useState } from "react";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIME_SLOTS = [
  "08:30 - 10:00",
  "10:15 - 11:45",
  "13:30 - 15:00",
  "15:15 - 16:45",
];

const INITIAL_SESSIONS = [
  {
    id: 1,
    module: "Distributed Systems",
    type: "CM",
    group: "G1-A",
    teacher: "Prof. Nadia Benali",
    room: "Amphi A-101",
    day: "Monday",
    time: "08:30 - 10:00",
    status: "Validated",
  },
  {
    id: 2,
    module: "Linear Algebra II",
    type: "TD",
    group: "G1-B",
    teacher: "Dr. Karim Mansouri",
    room: "Salle B-204",
    day: "Tuesday",
    time: "10:15 - 11:45",
    status: "Pending",
  },
  {
    id: 3,
    module: "Database Engineering",
    type: "TP",
    group: "G2-A",
    teacher: "Prof. Salma Idrissi",
    room: "Lab Info 03",
    day: "Wednesday",
    time: "13:30 - 15:00",
    status: "Urgent",
  },
  {
    id: 4,
    module: "Software Architecture",
    type: "CM",
    group: "G1-A",
    teacher: "Dr. Youssef Tazi",
    room: "Amphi C-102",
    day: "Thursday",
    time: "15:15 - 16:45",
    status: "Validated",
  },
];

const STATUS_STYLES = {
  Validated: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Urgent: "bg-red-50 text-red-700 border-red-200",
};

export default function N1DashboardPage() {
  const [sessions, setSessions] = useState(INITIAL_SESSIONS);
  const [moduleName, setModuleName] = useState("");
  const [type, setType] = useState("CM");
  const [group, setGroup] = useState("");
  const [teacher, setTeacher] = useState("");
  const [day, setDay] = useState("Monday");
  const [time, setTime] = useState("08:30 - 10:00");
  const [room, setRoom] = useState("");
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const handleSuggestSchedule = () => {
    setIsSuggesting(true);
    setSuccessMessage("");

    setTimeout(() => {
      setDay("Wednesday");
      setTime("10:15 - 11:45");
      setRoom("Amphi B-204");
      setIsSuggesting(false);
    }, 1000);
  };

  const handleCreateSession = (e) => {
    e.preventDefault();
    if (!moduleName.trim() || !group.trim() || !teacher.trim()) {
      return;
    }

    const newSession = {
      id: Date.now(),
      module: moduleName.trim(),
      type,
      group: group.trim(),
      teacher: teacher.trim(),
      room: room.trim() || "Salle A-105",
      day,
      time,
      status: "Pending",
    };

    setSessions((prev) => [newSession, ...prev]);
    setSuccessMessage(
      `Session "${newSession.module} (${newSession.type})" scheduled for ${newSession.day} at ${newSession.time} in ${newSession.room}.`
    );

    setModuleName("");
    setGroup("");
    setTeacher("");
    setRoom("");
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Department Head Dashboard (N1)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create academic sessions, resolve room conflicts, and manage department timetables.
          </p>
        </div>
        <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          Spring Semester 2026
        </span>
      </div>

      {/* Timetable Creation Form */}
      <section
        id="timetable"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Schedule New Session
            </h2>
            <p className="text-sm text-slate-500">
              Fill in session details or use smart scheduling to auto-pick an available slot.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSuggestSchedule}
            disabled={isSuggesting}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSuggesting ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                Finding best slot...
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
                </svg>
                Suggest Best Schedule
              </>
            )}
          </button>
        </div>

        {successMessage && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage("")}
              className="ml-4 cursor-pointer text-xs font-semibold text-emerald-700 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <form onSubmit={handleCreateSession} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Module
            </label>
            <input
              type="text"
              required
              value={moduleName}
              onChange={(e) => setModuleName(e.target.value)}
              placeholder="e.g. Machine Learning"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Session Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="CM">CM (Lecture)</option>
              <option value="TD">TD (Tutorial)</option>
              <option value="TP">TP (Lab / Practical)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Group
            </label>
            <input
              type="text"
              required
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              placeholder="e.g. G1-A"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Teacher
            </label>
            <input
              type="text"
              required
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
              placeholder="e.g. Dr. Amine Alami"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Day
            </label>
            <select
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Time
            </label>
            <select
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {TIME_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Room
            </label>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="Auto-filled or e.g. Salle B-204"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              className="w-full cursor-pointer rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 sm:w-auto"
            >
              Create Session
            </button>
          </div>
        </form>
      </section>

      {/* Timetable Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Scheduled Classes ({sessions.length})
          </h2>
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
              {sessions.map((session) => (
                <tr key={session.id} className="transition hover:bg-slate-50/70">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-slate-900">{session.module}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {session.type} · {session.group}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                    {session.teacher}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                    {session.room}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                    {session.day}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                    {session.time}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_STYLES[session.status] || STATUS_STYLES.Pending
                      }`}
                    >
                      {session.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
