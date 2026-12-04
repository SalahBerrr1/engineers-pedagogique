"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import toast from "react-hot-toast";

const SESSION_STATUS_STYLES = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  CANCELLED: "border-red-200 bg-red-50 text-red-700",
  UNASSIGNED: "border-slate-300 bg-slate-100 text-slate-700",
};

export default function TeacherDashboardPage() {
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);
  const [activeTab, setActiveTab] = useState("attendance");

  // Resources state
  const [modules, setModules] = useState([]);
  const [resources, setResources] = useState([]);
  const [resModuleId, setResModuleId] = useState("");
  const [resTitle, setResTitle] = useState("");
  const [resType, setResType] = useState("COURS");
  const [resFile, setResFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [editingResource, setEditingResource] = useState(null);
  const [editResTitle, setEditResTitle] = useState("");
  const [editResModuleId, setEditResModuleId] = useState("");
  const [isSavingResEdit, setIsSavingResEdit] = useState(false);
  const [togglingResId, setTogglingResId] = useState(null);
  const [deletingResId, setDeletingResId] = useState(null);

  // Active Live Attendance State
  const [activeSession, setActiveSession] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attendanceStatus, setAttendanceStatus] = useState("CLOSED");
  const [autoClosed, setAutoClosed] = useState(false);
  const [liveStudents, setLiveStudents] = useState([]);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions", {
        headers: { "x-user-role": "TEACHER" },
      });
      if (!res.ok) throw new Error("Failed to load sessions.");
      const data = await res.json();
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || "Unable to load teacher schedule.");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const fetchResources = useCallback(async () => {
    try {
      const email = localStorage.getItem("pui_email") || "teacher@pui.edu";
      const res = await fetch("/api/resources", {
        headers: {
          "x-user-role": "TEACHER",
          "x-user-email": email,
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      setResources(data.resources || []);
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const email = localStorage.getItem("pui_email") || "teacher@pui.edu";

    Promise.all([
      fetch("/api/sessions", { headers: { "x-user-role": "TEACHER" } }).then((r) => r.json()),
      fetch("/api/modules").then((r) => r.json()),
      fetch("/api/resources", {
        headers: { "x-user-role": "TEACHER", "x-user-email": email },
      }).then((r) => r.json()),
    ])
      .then(([sessionData, moduleData, resourceData]) => {
        if (!active) return;
        if (Array.isArray(sessionData)) setSessions(sessionData);
        if (Array.isArray(moduleData)) {
          setModules(moduleData);
          if (moduleData.length > 0) setResModuleId(String(moduleData[0].id));
        }
        if (resourceData?.resources) setResources(resourceData.resources);
      })
      .catch(() => {
        if (active) toast.error("Unable to load teacher data.");
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const fetchLiveAttendance = useCallback(async (sessionId) => {
    try {
      const res = await fetch(`/api/attendance/live?sessionId=${sessionId}`);
      if (!res.ok) return;
      const data = await res.json();
      setLiveStudents(data.students || []);
      if (data.attendanceSession) {
        setAttendanceStatus(data.attendanceSession.status);
        setAutoClosed(Boolean(data.attendanceSession.autoClosed));
      }
    } catch {
      // Ignore transient polling errors
    }
  }, []);

  const generateQrForSession = useCallback(
    async (sessionObj, isAutoRefresh = false) => {
      if (!sessionObj) return;
      setIsGeneratingQr(true);
      try {
        const res = await fetch("/api/attendance/generate-qr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: sessionObj.id }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate QR code.");
        }

        const remainingSeconds = data.expiresAt
          ? Math.max(1, Math.round((new Date(data.expiresAt).getTime() - Date.now()) / 1000))
          : 20;

        setActiveSession(sessionObj);
        setQrToken(data.token);
        setQrUrl(data.qrUrl);
        setAttendanceStatus(data.status || "OPEN");
        setAutoClosed(false);
        setSecondsLeft(remainingSeconds);

        if (!isAutoRefresh) {
          toast.success("Attendance QR generated (valid for 20 seconds).");
        }
        await fetchLiveAttendance(sessionObj.id);
      } catch (err) {
        toast.error(err.message || "Unable to generate QR code.");
      } finally {
        setIsGeneratingQr(false);
      }
    },
    [fetchLiveAttendance]
  );

  // 20-second countdown timer + auto-regenerate at 0
  useEffect(() => {
    if (!activeSession || attendanceStatus !== "OPEN") return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          generateQrForSession(activeSession, true);
          return 20;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activeSession, attendanceStatus, generateQrForSession]);

  // Poll live attendance every 3 seconds
  useEffect(() => {
    if (!activeSession) return;

    const poller = setInterval(() => {
      fetchLiveAttendance(activeSession.id);
    }, 3000);

    return () => clearInterval(poller);
  }, [activeSession, fetchLiveAttendance]);

  const handleToggleStudentStatus = async (student) => {
    if (!activeSession) return;
    const nextStatus = student.status === "PRESENT" ? "ABSENT" : "PRESENT";

    try {
      const res = await fetch("/api/attendance/record", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: student.id,
          sessionId: activeSession.id,
          status: nextStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update attendance.");
      }

      await fetchLiveAttendance(activeSession.id);
      toast.success(`${student.name} marked ${nextStatus}.`);
    } catch (err) {
      toast.error(err.message || "Unable to update attendance.");
    }
  };

  const handleCloseAttendance = async () => {
    if (!activeSession) return;
    setIsClosing(true);

    try {
      const res = await fetch("/api/attendance/close", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: activeSession.id }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to close attendance session.");
      }

      setAttendanceStatus("CLOSED");
      setSecondsLeft(0);
      toast.success(data.message || "Attendance validated and closed.");
      await fetchLiveAttendance(activeSession.id);
    } catch (err) {
      toast.error(err.message || "Unable to close attendance session.");
    } finally {
      setIsClosing(false);
    }
  };

  const handleDeclareAbsence = async (sessionId) => {
    setCancellingId(sessionId);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to declare absence.");
      }

      toast.success(
        "Absence declared. The Department Head has been notified to schedule a makeup session."
      );
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to declare absence.");
    } finally {
      setCancellingId(null);
    }
  };

  const handleUploadResource = async (e) => {
    e.preventDefault();
    if (!resModuleId || !resTitle.trim() || !resFile) {
      toast.error("Please select a module, enter a title, and choose a file.");
      return;
    }

    setIsUploading(true);
    try {
      const email = localStorage.getItem("pui_email") || "teacher@pui.edu";
      const formData = new FormData();
      formData.append("moduleId", resModuleId);
      formData.append("title", resTitle.trim());
      formData.append("type", resType);
      formData.append("file", resFile);
      formData.append("role", "TEACHER");
      formData.append("email", email);

      const res = await fetch("/api/resources", {
        method: "POST",
        headers: {
          "x-user-role": "TEACHER",
          "x-user-email": email,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload resource.");
      }

      toast.success(`Uploaded "${data.title}" v${data.version}!`);
      setResTitle("");
      setResFile(null);
      await fetchResources();
    } catch (err) {
      toast.error(err.message || "Unable to upload resource.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleToggleResourceVisibility = async (resItem) => {
    setTogglingResId(resItem.id);
    try {
      const res = await fetch(`/api/resources/${resItem.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "TEACHER",
        },
        body: JSON.stringify({ isPublic: !resItem.isPublic }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update visibility.");
      }

      toast.success(
        `"${resItem.title}" is now ${!resItem.isPublic ? "Public" : "Private (Draft)"}.`
      );
      await fetchResources();
    } catch (err) {
      toast.error(err.message || "Unable to update visibility.");
    } finally {
      setTogglingResId(null);
    }
  };

  const openEditResourceModal = (resItem) => {
    setEditingResource(resItem);
    setEditResTitle(resItem.title || "");
    setEditResModuleId(String(resItem.moduleId || ""));
  };

  const handleSaveResourceEdit = async (e) => {
    e.preventDefault();
    if (!editingResource || !editResTitle.trim() || !editResModuleId) {
      toast.error("Title and Module are required.");
      return;
    }

    setIsSavingResEdit(true);
    try {
      const res = await fetch(`/api/resources/${editingResource.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "TEACHER",
        },
        body: JSON.stringify({
          title: editResTitle.trim(),
          moduleId: Number(editResModuleId),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update resource.");
      }

      setEditingResource(null);
      toast.success("Resource updated successfully!");
      await fetchResources();
    } catch (err) {
      toast.error(err.message || "Unable to update resource.");
    } finally {
      setIsSavingResEdit(false);
    }
  };

  const handleDeleteResource = async (resItem) => {
    if (!window.confirm("Are you sure you want to delete this resource?")) {
      return;
    }

    setDeletingResId(resItem.id);
    try {
      const res = await fetch(`/api/resources/${resItem.id}`, {
        method: "DELETE",
        headers: { "x-user-role": "TEACHER" },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete resource.");
      }

      toast.success("Resource deleted.");
      await fetchResources();
    } catch (err) {
      toast.error(err.message || "Unable to delete resource.");
    } finally {
      setDeletingResId(null);
    }
  };

  const presentCount = liveStudents.filter((s) => s.status === "PRESENT").length;
  const absentCount = liveStudents.length - presentCount;

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="space-y-8">
      {/* Edit Resource Modal */}
      {editingResource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  Edit Resource v{editingResource.version}
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Update Resource Details
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingResource(null)}
                aria-label="Close modal"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveResourceEdit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={editResTitle}
                  onChange={(e) => setEditResTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Module
                </label>
                <select
                  required
                  value={editResModuleId}
                  onChange={(e) => setEditResModuleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingResource(null)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingResEdit}
                  className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isSavingResEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Teacher Portal · Schedule &amp; Live Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Take live QR attendance, manually override statuses, or declare absences for makeup scheduling.
          </p>
        </div>
        {activeSession && activeTab === "attendance" && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Present: {presentCount}
            </span>
            <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
              Absent: {absentCount}
            </span>
          </div>
        )}
      </div>

      {/* Teacher Tab Switcher */}
      <div className="flex border-b border-slate-200 bg-white px-4 rounded-t-2xl">
        <button
          type="button"
          onClick={() => setActiveTab("attendance")}
          className={`cursor-pointer border-b-2 px-4 py-3.5 text-sm font-semibold transition ${
            activeTab === "attendance"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Schedule &amp; Attendance
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("resources")}
          className={`cursor-pointer border-b-2 px-4 py-3.5 text-sm font-semibold transition ${
            activeTab === "resources"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Resources ({resources.length})
        </button>
      </div>

      {activeTab === "resources" ? (
        <div id="resources" className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">
              Upload Pedagogical Resource
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Uploading a file with an existing Module + Title automatically creates a new version (e.g., v1.0 → v2.0).
            </p>

            <form onSubmit={handleUploadResource} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Module
                </label>
                <select
                  required
                  value={resModuleId}
                  onChange={(e) => setResModuleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="e.g. Distributed Systems Lecture Notes"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Type
                </label>
                <select
                  value={resType}
                  onChange={(e) => setResType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="COURS">COURS</option>
                  <option value="TD">TD</option>
                  <option value="TP">TP</option>
                  <option value="ANNALES">ANNALES</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  File
                </label>
                <input
                  type="file"
                  required
                  onChange={(e) => setResFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  disabled={isUploading}
                  className="cursor-pointer rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isUploading ? "Uploading..." : "Upload Resource"}
                </button>
              </div>
            </form>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Uploaded Resources &amp; Version History ({resources.length})
              </h3>
            </div>
            {resources.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No resources uploaded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3.5">Resource</th>
                      <th className="px-6 py-3.5">Module</th>
                      <th className="px-6 py-3.5">Visibility</th>
                      <th className="px-6 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {resources.map((resItem) => {
                      const isPublic = resItem.isPublic !== false;
                      return (
                        <tr key={resItem.id} className="transition hover:bg-slate-50/70">
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {resItem.title}
                              </span>
                              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                                v{resItem.version}
                              </span>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                                {resItem.type}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {resItem.fileName} ·{" "}
                              {Math.max(1, Math.round((resItem.fileSize || 0) / 1024))} KB
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                            {resItem.module?.name || `Module #${resItem.moduleId}`}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isPublic
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-slate-300 bg-slate-100 text-slate-600"
                              }`}
                            >
                              {isPublic ? "Public" : "Private (Draft)"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right">
                            <div className="inline-flex items-center justify-end gap-2.5">
                              {/* Visibility Toggle */}
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isPublic}
                                disabled={togglingResId === resItem.id}
                                onClick={() => handleToggleResourceVisibility(resItem)}
                                title={isPublic ? "Make Private (Draft)" : "Make Public"}
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                                  isPublic ? "bg-emerald-500" : "bg-slate-300"
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition ${
                                    isPublic ? "translate-x-5" : "translate-x-0.5"
                                  }`}
                                />
                              </button>

                              {/* Download */}
                              <a
                                href={`/api/resources/${resItem.id}/download?role=TEACHER`}
                                title="Download file"
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                              >
                                Download
                              </a>

                              {/* Edit Pencil Icon */}
                              <button
                                type="button"
                                onClick={() => openEditResourceModal(resItem)}
                                title="Edit resource"
                                aria-label="Edit resource"
                                className="cursor-pointer rounded-lg p-1.5 text-blue-600 transition hover:bg-blue-50 hover:text-blue-700"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                                </svg>
                              </button>

                              {/* Delete Trash Icon */}
                              <button
                                type="button"
                                onClick={() => handleDeleteResource(resItem)}
                                disabled={deletingResId === resItem.id}
                                title="Delete resource"
                                aria-label="Delete resource"
                                className="cursor-pointer rounded-lg p-1.5 text-red-600 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
      <>
      {/* Teacher Schedule */}
      <section
        id="timetable"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              My Scheduled Sessions ({sessions.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click &quot;Take Attendance&quot; on any active session to launch the live QR check-in.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchSessions}
            className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            Refresh
          </button>
        </div>

        {loadingSessions ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading your schedule...
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No scheduled sessions found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Module</th>
                  <th className="px-6 py-3.5">Room</th>
                  <th className="px-6 py-3.5">Day</th>
                  <th className="px-6 py-3.5">Time</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {sessions.map((session) => {
                  const isCancelled = session.status === "CANCELLED";
                  const isUnassigned = session.status === "UNASSIGNED";
                  return (
                    <tr key={session.id} className="transition hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900">
                          {session.module?.name || `Module #${session.moduleId}`}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {session.type} · {session.group?.name || "All Groups / Promotion"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                        {session.room?.code || "Unassigned"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.day || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.time || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            SESSION_STATUS_STYLES[session.status] || SESSION_STATUS_STYLES.DRAFT
                          }`}
                        >
                          {session.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => generateQrForSession(session)}
                            disabled={isCancelled || isUnassigned || isGeneratingQr}
                            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                              isCancelled || isUnassigned
                                ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                : "cursor-pointer bg-blue-600 text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                            }`}
                          >
                            Take Attendance
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeclareAbsence(session.id)}
                            disabled={isCancelled || cancellingId === session.id}
                            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                              isCancelled
                                ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                : "cursor-pointer border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"
                            }`}
                          >
                            {cancellingId === session.id
                              ? "..."
                              : isCancelled
                              ? "Cancelled"
                              : "Declare Absence"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Live QR & Polling Attendance Section */}
      {activeSession && (
        <div id="attendance" className="space-y-6">
          <section className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      attendanceStatus === "OPEN"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                    }`}
                  >
                    {attendanceStatus === "OPEN" ? "LIVE · OPEN" : "CLOSED"}
                  </span>
                  {attendanceStatus === "CLOSED" && autoClosed && (
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      Auto-closed (Time Expired)
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-500">
                    {activeSession.group?.name || "Promotion"} · {activeSession.room?.code || ""}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">
                  {activeSession.module?.name || `Session #${activeSession.id}`} — Attendance QR
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => generateQrForSession(activeSession)}
                  disabled={isGeneratingQr || attendanceStatus === "CLOSED"}
                  className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Refresh QR Now
                </button>
                <button
                  type="button"
                  onClick={handleCloseAttendance}
                  disabled={isClosing || attendanceStatus === "CLOSED"}
                  className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                >
                  {isClosing ? "Closing..." : "Validate and Close"}
                </button>
              </div>
            </div>

            {attendanceStatus === "OPEN" && qrUrl ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-6 text-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <QRCodeSVG value={qrUrl} size={210} />
                </div>
                <p className="mt-4 text-sm font-bold text-slate-900">
                  Token: <span className="font-mono text-blue-700">{qrToken}</span> · Auto-refreshes in{" "}
                  <span className="font-mono text-blue-700">{formatTimer(secondsLeft)}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Code auto-refreshes every 20 seconds for security.
                </p>
                <a
                  href={`/attend/${qrToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 text-xs font-medium text-blue-600 underline hover:text-blue-800"
                >
                  {qrUrl}
                </a>
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm font-medium text-slate-600">
                Attendance session is closed. Unscanned students have been marked ABSENT.
              </div>
            )}
          </section>

          {/* Live Student Attendance List (polled every 3s) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Live Student List ({liveStudents.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-updates every 3 seconds when students scan the QR code.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live Sync
              </span>
            </div>

            {liveStudents.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No students found in this group.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3.5">Student</th>
                      <th className="px-6 py-3.5">Mode</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="px-6 py-3.5 text-right">Manual Toggle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {liveStudents.map((student) => {
                      const isPresent = student.status === "PRESENT";
                      return (
                        <tr key={student.id} className="transition hover:bg-slate-50/70">
                          <td className="px-6 py-4">
                            <div className="font-semibold text-slate-900">{student.name}</div>
                            <div className="text-xs text-slate-500">{student.email}</div>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-xs font-medium text-slate-500">
                            {student.mode || "—"}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isPresent
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-red-200 bg-red-50 text-red-700"
                              }`}
                            >
                              {student.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isPresent}
                              onClick={() => handleToggleStudentStatus(student)}
                              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 ${
                                isPresent ? "bg-emerald-500" : "bg-red-400"
                              }`}
                            >
                              <span className="sr-only">
                                Toggle attendance for {student.name}
                              </span>
                              <span
                                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                                  isPresent ? "translate-x-7" : "translate-x-1"
                                }`}
                              />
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
        </div>
      )}
      </>
      )}
    </div>
  );
}
