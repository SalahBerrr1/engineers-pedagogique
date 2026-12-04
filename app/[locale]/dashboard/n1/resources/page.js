"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function N1ResourcesPage() {
  const [resourceTree, setResourceTree] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/resources?role=N1", {
      headers: { "x-user-role": "N1" },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to load pedagogical resources.");
        }
        setResourceTree(data?.groupedByModule || []);
      })
      .catch((err) => {
        if (active) toast.error(err.message || "Unable to load resources.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-700">
            Read-only access (◎)
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Resources Oversight
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Audit uploaded course materials and version history across all modules (Read-only access (◎) per university policy).
          </p>
        </div>

        <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-600">
          Read-Only Audit View
        </span>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading pedagogical resources...
          </div>
        ) : resourceTree.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
            No pedagogical resources uploaded yet.
          </div>
        ) : (
          <div className="space-y-4">
            {resourceTree.map((modGroup) => (
              <div
                key={modGroup.moduleId}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="text-sm font-bold text-slate-900">
                    {modGroup.moduleName}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {modGroup.resources.length} version(s)
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {modGroup.resources.map((resItem) => (
                    <div
                      key={resItem.id}
                      className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-800">
                            {resItem.title}
                          </span>
                          <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                            v{resItem.version}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                            {resItem.type}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Uploaded by {resItem.uploadedBy?.name || "Faculty"} ·{" "}
                          {resItem.fileName} ·{" "}
                          {new Date(resItem.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <a
                        href={`/api/resources/${resItem.id}/download?role=N1`}
                        className="inline-flex w-fit items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                      >
                        Inspect File
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
