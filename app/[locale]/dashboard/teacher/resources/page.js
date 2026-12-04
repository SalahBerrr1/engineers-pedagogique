"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function TeacherResourcesPage() {
  const [modules, setModules] = useState([]);
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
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
      fetch("/api/modules").then((r) => r.json()),
      fetch("/api/resources", {
        headers: { "x-user-role": "TEACHER", "x-user-email": email },
      }).then((r) => r.json()),
    ])
      .then(([moduleData, resourceData]) => {
        if (!active) return;
        if (Array.isArray(moduleData)) {
          setModules(moduleData);
          if (moduleData.length > 0) setResModuleId(String(moduleData[0].id));
        }
        if (resourceData?.resources) setResources(resourceData.resources);
      })
      .catch(() => {
        if (active) toast.error("Unable to load pedagogical resources.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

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
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveResourceEdit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={editResTitle}
                  onChange={(e) => setEditResTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Module
                </label>
                <select
                  required
                  value={editResModuleId}
                  onChange={(e) => setEditResModuleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingResource(null)}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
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

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Pedagogical Resources
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload lecture notes, TD sheets, and lab guides with automatic versioning and visibility controls.
        </p>
      </div>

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
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading resources...
          </div>
        ) : resources.length === 0 ? (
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

                          <a
                            href={`/api/resources/${resItem.id}/download?role=TEACHER`}
                            title="Download file"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          >
                            Download
                          </a>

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
  );
}
