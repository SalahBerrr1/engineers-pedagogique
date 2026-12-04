"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

const ROLE_REDIRECTS = {
  N1: "/dashboard/n1",
  TEACHER: "/dashboard/teacher",
  STUDENT: "/dashboard/student",
  N3: "/dashboard/rectorate",
};

export default function DeanDashboardPage() {
  const router = useRouter();
  const locale = useLocale();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    semester: "S1",
    totalStudents: 0,
    totalTeachers: 0,
    totalAbsences: 0,
    pendingJustifications: 0,
    scheduledSessionsCount: 0,
    totalAvailableSlots: 0,
    roomUtilizationPct: 0,
    departments: [],
  });

  const [rooms, setRooms] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);
  const [semester, setSemester] = useState("S1");
  const [selectedDepartments, setSelectedDepartments] = useState({});
  const [savingRoomId, setSavingRoomId] = useState(null);
  const [togglingRoomId, setTogglingRoomId] = useState(null);

  // Add New Room Modal state
  const [isAddRoomOpen, setIsAddRoomOpen] = useState(false);
  const [newRoomCode, setNewRoomCode] = useState("");
  const [newRoomCapacity, setNewRoomCapacity] = useState("40");
  const [newRoomType, setNewRoomType] = useState("AMPHI");
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);

  // Add New Department Modal state
  const [isAddDeptOpen, setIsAddDeptOpen] = useState(false);
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptCode, setNewDeptCode] = useState("");
  const [isCreatingDept, setIsCreatingDept] = useState(false);

  const loadDeanData = useCallback(async (role, email) => {
    const headers = {
      "x-user-role": role,
      "x-user-email": email,
    };

    const [statsRes, roomsRes, deptsRes] = await Promise.all([
      fetch("/api/dashboard/dean", { headers }),
      fetch("/api/rooms/attributions", { headers }),
      fetch("/api/departments", { headers }),
    ]);

    const [statsData, roomsData, deptsData] = await Promise.all([
      statsRes.json(),
      roomsRes.json(),
      deptsRes.json(),
    ]);

    if (!statsRes.ok) {
      throw new Error(statsData.error || "Failed to load Dean statistics.");
    }
    if (!roomsRes.ok) {
      throw new Error(roomsData.error || "Failed to load room attributions.");
    }
    if (!deptsRes.ok) {
      throw new Error(deptsData.error || "Failed to load faculty departments.");
    }

    return { statsData, roomsData, deptsData };
  }, []);

  useEffect(() => {
    let active = true;
    const role = (localStorage.getItem("pui_role") || "").toUpperCase();
    const email = localStorage.getItem("pui_email") || "dean@pui.edu";

    if (role !== "DEAN" && role !== "N2") {
      router.replace(`/${locale}${ROLE_REDIRECTS[role] || "/login"}`);
      return;
    }

    loadDeanData(role, email)
      .then(({ statsData, roomsData, deptsData }) => {
        if (!active) return;
        setAuthorized(true);
        setStats(statsData);
        setSemester(roomsData.semester || statsData.semester || "S1");
        const roomList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
        setRooms(roomList);
        setDepartmentsList(
          Array.isArray(deptsData.departments) ? deptsData.departments : []
        );

        const initialSelections = {};
        for (const r of roomList) {
          if (r.currentAttribution?.departmentId) {
            initialSelections[r.id] = r.currentAttribution.departmentId;
          }
        }
        setSelectedDepartments(initialSelections);
      })
      .catch((err) => {
        if (active) {
          setAuthorized(true);
          toast.error(err.message || "Unable to load Dean dashboard.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router, locale, loadDeanData]);

  const handleSaveAttribution = async (roomId) => {
    const departmentId = selectedDepartments[roomId];
    if (!departmentId) {
      toast.error("Please select a department first.");
      return;
    }

    setSavingRoomId(roomId);
    try {
      const role = (localStorage.getItem("pui_role") || "DEAN").toUpperCase();
      const email = localStorage.getItem("pui_email") || "dean@pui.edu";
      const res = await fetch("/api/rooms/attributions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": role,
          "x-user-email": email,
        },
        body: JSON.stringify({ roomId, departmentId, semester }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to attribute room.");
      }

      toast.success(data.message || "Room attributed successfully.");
      const refreshed = await loadDeanData(role, email);
      setRooms(refreshed.roomsData.rooms || []);
      setDepartmentsList(refreshed.deptsData.departments || []);
    } catch (err) {
      toast.error(err.message || "Unable to save room attribution.");
    } finally {
      setSavingRoomId(null);
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!newRoomCode.trim() || !newRoomCapacity) {
      toast.error("Please enter a room code and capacity.");
      return;
    }

    setIsCreatingRoom(true);
    try {
      const role = (localStorage.getItem("pui_role") || "N2").toUpperCase();
      const email = localStorage.getItem("pui_email") || "dean@pui.edu";
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": role,
          "x-user-email": email,
        },
        body: JSON.stringify({
          code: newRoomCode.trim(),
          capacity: Number(newRoomCapacity),
          type: newRoomType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create room.");
      }

      toast.success(`Room "${data.code}" created successfully.`);
      setIsAddRoomOpen(false);
      setNewRoomCode("");
      setNewRoomCapacity("40");
      setNewRoomType("AMPHI");
      const refreshed = await loadDeanData(role, email);
      setStats(refreshed.statsData);
      setRooms(refreshed.roomsData.rooms || []);
    } catch (err) {
      toast.error(err.message || "Unable to create room.");
    } finally {
      setIsCreatingRoom(false);
    }
  };

  const handleToggleRoomStatus = async (room) => {
    const nextStatus =
      room.status === "AVAILABLE" ? "MAINTENANCE" : "AVAILABLE";
    setTogglingRoomId(room.id);
    try {
      const role = (localStorage.getItem("pui_role") || "N2").toUpperCase();
      const email = localStorage.getItem("pui_email") || "dean@pui.edu";
      const res = await fetch(`/api/rooms/${room.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": role,
          "x-user-email": email,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update room status.");
      }

      toast.success(`Room "${room.code}" marked as ${nextStatus}.`);
      const refreshed = await loadDeanData(role, email);
      setStats(refreshed.statsData);
      setRooms(refreshed.roomsData.rooms || []);
    } catch (err) {
      toast.error(err.message || "Unable to update room status.");
    } finally {
      setTogglingRoomId(null);
    }
  };

  const handleCreateDepartment = async (e) => {
    e.preventDefault();
    if (!newDeptName.trim() || !newDeptCode.trim()) {
      toast.error("Please enter both Department Name and Code.");
      return;
    }

    setIsCreatingDept(true);
    try {
      const role = (localStorage.getItem("pui_role") || "N2").toUpperCase();
      const email = localStorage.getItem("pui_email") || "dean@pui.edu";
      const res = await fetch("/api/departments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": role,
          "x-user-email": email,
        },
        body: JSON.stringify({
          name: newDeptName.trim(),
          code: newDeptCode.trim().toUpperCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create department.");
      }

      toast.success(`Department "${data.name}" (${data.code}) created.`);
      setIsAddDeptOpen(false);
      setNewDeptName("");
      setNewDeptCode("");
      const refreshed = await loadDeanData(role, email);
      setDepartmentsList(refreshed.deptsData.departments || []);
    } catch (err) {
      toast.error(err.message || "Unable to create department.");
    } finally {
      setIsCreatingDept(false);
    }
  };

  if (!authorized && loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  const maxDeptTotal = Math.max(
    1,
    ...(stats.departments || []).map((d) => d.students + d.teachers)
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-xs font-semibold text-amber-800">
            Dean Portal (N2) · Faculty Governance
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Faculty Overview &amp; Room Attribution
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor cross-department KPIs, attendance health, and allocate campus rooms for Semester {semester}.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-right">
          <p className="text-xs font-medium text-slate-500">Active Semester</p>
          <p className="text-lg font-bold text-slate-900">{semester}</p>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total Students
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.totalStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.totalTeachers} faculty teachers enrolled
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total Absences
          </p>
          <p className="mt-2 text-3xl font-bold text-red-600">
            {stats.totalAbsences}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Recorded across closed sessions
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Pending Justifications
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-600">
            {stats.pendingJustifications}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Awaiting N1 review
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Room Utilization %
          </p>
          <p className="mt-2 text-3xl font-bold text-blue-600">
            {stats.roomUtilizationPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.scheduledSessionsCount} / {stats.totalAvailableSlots} weekly slots
          </p>
        </div>
      </section>

      {/* Department Comparison */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Department Comparison
          </h2>
          <p className="text-sm text-slate-500">
            Student and teacher distribution across university departments.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(stats.departments || []).map((dept) => {
            const pct = Math.round(
              ((dept.students + dept.teachers) / maxDeptTotal) * 100
            );
            return (
              <div
                key={dept.name}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {dept.name}
                  </h3>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-blue-700">
                      {dept.students} Students
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-700">
                      {dept.teachers} Teachers
                    </span>
                  </div>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Faculty Departments Section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Faculty Departments ({departmentsList.length})
            </h2>
            <p className="text-sm text-slate-500">
              Manage academic departments in your faculty and view their attributed rooms for {semester}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddDeptOpen(true)}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            + Add New Department
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading departments...
          </div>
        ) : departmentsList.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No departments found. Click &quot;+ Add New Department&quot; to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Department Name</th>
                  <th className="px-6 py-3.5">Code</th>
                  <th className="px-6 py-3.5 text-right">Attributed Rooms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {departmentsList.map((dept) => (
                  <tr key={dept.id} className="transition hover:bg-slate-50/70">
                    <td className="px-6 py-4 font-semibold text-slate-900">
                      {dept.name}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                        {dept.code}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right font-semibold text-slate-700">
                      {dept.attributedRoomsCount ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Room Attribution Panel */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Room Management &amp; Attribution ({semester})
            </h2>
            <p className="text-sm text-slate-500">
              Add rooms, toggle availability/maintenance status, and assign rooms to departments for {semester}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddRoomOpen(true)}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            + Add New Room
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading rooms...
          </div>
        ) : rooms.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No rooms found in the database.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Code</th>
                  <th className="px-6 py-3.5">Capacity</th>
                  <th className="px-6 py-3.5">Type</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Department Attribution</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rooms.map((room) => {
                  const currentDept = room.currentAttribution?.departmentId || "";
                  const selectedDept = selectedDepartments[room.id] ?? currentDept;
                  return (
                    <tr key={room.id} className="transition hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-6 py-4 font-bold text-slate-900">
                        {room.code}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                        {room.capacity} seats
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {room.type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              room.status === "AVAILABLE"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-red-200 bg-red-50 text-red-700"
                            }`}
                          >
                            {room.status}
                          </span>
                          <button
                            type="button"
                            disabled={togglingRoomId === room.id}
                            onClick={() => handleToggleRoomStatus(room)}
                            className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                          >
                            {togglingRoomId === room.id
                              ? "..."
                              : room.status === "AVAILABLE"
                                ? "Set Maintenance"
                                : "Set Available"}
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <select
                          value={selectedDept}
                          onChange={(e) =>
                            setSelectedDepartments((prev) => ({
                              ...prev,
                              [room.id]: e.target.value,
                            }))
                          }
                          className="w-56 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        >
                          <option value="">Unattributed</option>
                          {departmentsList.map((dept) => (
                            <option key={dept.id} value={dept.name}>
                              {dept.name} ({dept.code})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <button
                          type="button"
                          disabled={savingRoomId === room.id || !selectedDept}
                          onClick={() => handleSaveAttribution(room.id)}
                          className="cursor-pointer rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {savingRoomId === room.id ? "Saving..." : "Save"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add New Department Modal */}
      {isAddDeptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Add New Department
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Create a new department under your faculty.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddDeptOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateDepartment} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Department Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Department of Mathematics"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Department Code
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., MATH"
                  value={newDeptCode}
                  onChange={(e) => setNewDeptCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddDeptOpen(false)}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingDept}
                  className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isCreatingDept ? "Creating..." : "Create Department"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add New Room Modal */}
      {isAddRoomOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Add New Room
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  New rooms are created with status AVAILABLE.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddRoomOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Room Code
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Amphi B"
                  value={newRoomCode}
                  onChange={(e) => setNewRoomCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newRoomCapacity}
                  onChange={(e) => setNewRoomCapacity(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Type
                </label>
                <select
                  value={newRoomType}
                  onChange={(e) => setNewRoomType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="AMPHI">AMPHI</option>
                  <option value="SMALL">SMALL</option>
                  <option value="LAB">LAB</option>
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddRoomOpen(false)}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingRoom}
                  className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isCreatingRoom ? "Creating..." : "Create Room"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
