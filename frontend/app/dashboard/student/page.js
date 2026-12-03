"use client";

const STUDENT_TIMETABLE = [
  {
    id: 1,
    module: "Distributed Systems",
    type: "CM",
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
    teacher: "Dr. Karim Mansouri",
    room: "Salle B-204",
    day: "Tuesday",
    time: "10:15 - 11:45",
    status: "Validated",
  },
  {
    id: 3,
    module: "Physics & Electronics",
    type: "TP",
    teacher: "Dr. Hicham Berrada",
    room: "Lab Phys 02",
    day: "Wednesday",
    time: "13:30 - 15:00",
    status: "Pending",
  },
  {
    id: 4,
    module: "Software Architecture",
    type: "CM",
    teacher: "Dr. Youssef Tazi",
    room: "Amphi C-102",
    day: "Thursday",
    time: "15:15 - 16:45",
    status: "Validated",
  },
];

const RESOURCES = [
  {
    id: 1,
    title: "Math_Course.pdf",
    module: "Linear Algebra II",
    size: "2.4 MB",
    updated: "Updated 2 days ago",
  },
  {
    id: 2,
    title: "Physics_TD.pdf",
    module: "Physics & Electronics",
    size: "1.8 MB",
    updated: "Updated 4 days ago",
  },
  {
    id: 3,
    title: "Algorithms_TP_Guide.pdf",
    module: "Distributed Systems",
    size: "3.1 MB",
    updated: "Updated 1 week ago",
  },
];

const STATUS_STYLES = {
  Validated: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function StudentDashboardPage() {
  const handleScanQr = () => {
    alert("Camera will open here");
  };

  const handleDownload = (fileName) => {
    alert(`Downloading ${fileName} (mock preview)`);
  };

  return (
    <div className="space-y-8">
      {/* Header + Mobile-first QR Scanner CTA */}
      <div className="flex flex-col gap-4 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-600 to-blue-700 p-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-blue-50">
            Group G1-A · Computer Engineering
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            Student Portal
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            View your weekly timetable, check in with QR attendance, and download course files.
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
            My Group Timetable (G1-A)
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

      {/* Course Resources List */}
      <section
        id="resources"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Course Resources
          </h2>
          <p className="text-sm text-slate-500">
            Lecture notes, TD sheets, and lab guides shared by your instructors
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {RESOURCES.map((resource) => (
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
                  <p className="font-semibold text-slate-900">{resource.title}</p>
                  <p className="text-xs text-slate-500">
                    {resource.module} · {resource.size} · {resource.updated}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownload(resource.title)}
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
      </section>
    </div>
  );
}
