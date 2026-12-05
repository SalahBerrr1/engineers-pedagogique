"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { generateWorkingTimeSlots } from "@/lib/timetable";

const DEFAULT_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const DEFAULT_SLOTS = [
  "08:00 - 09:30",
  "09:40 - 11:10",
  "11:20 - 12:50",
  "14:00 - 15:30",
  "15:40 - 17:10",
];

export function RattrapageModal({
  open,
  onClose,
  onSubmitted,
  teacherSessions = [],
}) {
  const t = useTranslations("Rattrapage");

  const [metaLoaded, setMetaLoaded] = useState(false);
  const [modules, setModules] = useState([]);
  const [groups, setGroups] = useState([]);
  const [workingDays, setWorkingDays] = useState(DEFAULT_DAYS);
  const [timeSlots, setTimeSlots] = useState(DEFAULT_SLOTS);

  const [moduleId, setModuleId] = useState("");
  const [type, setType] = useState("CM");
  const [groupId, setGroupId] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [roomId, setRoomId] = useState("");
  const [reason, setReason] = useState("");

  const [freeRooms, setFreeRooms] = useState([]);
  const [loadedRoomsKey, setLoadedRoomsKey] = useState("");
  const [teacherBusy, setTeacherBusy] = useState(false);
  const [groupBusy, setGroupBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Load modules, groups, and timetable config when modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;

    Promise.all([
      fetch("/api/config").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/modules").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/groups").then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([cfg, mods, grps]) => {
        if (!active) return;

        const days =
          Array.isArray(cfg?.workingDays) && cfg.workingDays.length > 0
            ? cfg.workingDays
            : DEFAULT_DAYS;
        const generatedSlots = cfg
          ? generateWorkingTimeSlots(cfg.startTime, cfg.endTime, {
              sessionDuration: cfg.sessionDuration,
              breakDuration: cfg.breakDuration,
              lunchDuration: cfg.lunchDuration,
            }).map((s) => s.time)
          : [];
        const slots = generatedSlots.length > 0 ? generatedSlots : DEFAULT_SLOTS;

        const modList = Array.isArray(mods) ? mods : [];
        const grpList = Array.isArray(grps) ? grps : [];

        setWorkingDays(days);
        setTimeSlots(slots);
        setModules(modList);
        setGroups(grpList);

        // Pre-select sensible defaults
        const teacherModuleIds = new Set(
          teacherSessions.map((s) => s.moduleId).filter(Boolean)
        );
        const preferredMod =
          modList.find((m) => teacherModuleIds.has(m.id)) || modList[0];

        setDay((prev) => (prev && days.includes(prev) ? prev : days[0] || "Monday"));
        setTime((prev) => (prev && slots.includes(prev) ? prev : slots[0] || ""));
        setModuleId((prev) =>
          prev && modList.some((m) => String(m.id) === prev)
            ? prev
            : preferredMod
              ? String(preferredMod.id)
              : ""
        );
      })
      .catch(() => {
        if (active) toast.error(t("loadMetaError"));
      })
      .finally(() => {
        if (active) setMetaLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [open, teacherSessions, t]);

  const loadingMeta = open && !metaLoaded;

  const selectedModule = useMemo(
    () => modules.find((m) => String(m.id) === moduleId) || null,
    [modules, moduleId]
  );

  const filteredGroups = useMemo(() => {
    if (!selectedModule) return groups;
    const matching = groups.filter(
      (g) =>
        Number(g.year) === Number(selectedModule.year) &&
        g.specialty === selectedModule.specialty
    );
    return matching.length > 0 ? matching : groups;
  }, [groups, selectedModule]);

  const effectiveGroupId = useMemo(() => {
    if (type === "CM") return "";
    if (filteredGroups.some((g) => String(g.id) === groupId)) return groupId;
    return filteredGroups[0] ? String(filteredGroups[0].id) : "";
  }, [type, filteredGroups, groupId]);

  const roomsQueryKey = open && day && time ? `${day}|${time}|${type}|${effectiveGroupId}` : "";
  const loadingRooms = Boolean(roomsQueryKey) && loadedRoomsKey !== roomsQueryKey;

  // Fetch free rooms whenever day, time, type, or group changes
  useEffect(() => {
    if (!roomsQueryKey) return;
    let active = true;

    const params = new URLSearchParams({
      day,
      time,
      type,
      mode: "NORMAL",
    });
    if (type !== "CM" && effectiveGroupId) {
      params.set("groupId", effectiveGroupId);
    }

    fetch(`/api/rattrapages/available-rooms?${params.toString()}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load free rooms.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const roomsList = Array.isArray(data.freeRooms) ? data.freeRooms : [];
        setFreeRooms(roomsList);
        setTeacherBusy(Boolean(data.teacherBusy));
        setGroupBusy(Boolean(data.groupBusy));
        setRoomId(roomsList.length > 0 ? String(roomsList[0].id) : "");
      })
      .catch(() => {
        if (active) {
          setFreeRooms([]);
          setRoomId("");
          toast.error(t("loadRoomsError"));
        }
      })
      .finally(() => {
        if (active) setLoadedRoomsKey(roomsQueryKey);
      });

    return () => {
      active = false;
    };
  }, [roomsQueryKey, day, time, type, effectiveGroupId, t]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!moduleId || !day || !time || !roomId) {
      toast.error(t("missingFields"));
      return;
    }
    if (type !== "CM" && !effectiveGroupId) {
      toast.error(t("missingGroup"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/rattrapages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: Number(moduleId),
          type,
          groupId: type === "CM" ? null : Number(effectiveGroupId),
          day,
          time,
          roomId: Number(roomId),
          reason: reason.trim() || null,
          mode: "NORMAL",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t("submitError"));
      }
      toast.success(t("submitSuccess"));
      setReason("");
      onSubmitted?.(data);
      onClose();
    } catch (err) {
      toast.error(err.message || t("submitError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t("modalTitle")}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t("modalSubtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("cancel")}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {loadingMeta ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {t("loading")}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Module & Type */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("module")}
                </label>
                <select
                  value={moduleId}
                  onChange={(e) => setModuleId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name} (Y{m.year} · {m.specialty})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("sessionType")}
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="CM">CM</option>
                  <option value="TD">TD</option>
                  <option value="TP">TP</option>
                </select>
              </div>
            </div>

            {/* Group (for TD / TP) */}
            {type !== "CM" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("group")}
                </label>
                <select
                  value={effectiveGroupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {filteredGroups.map((g) => (
                    <option key={g.id} value={String(g.id)}>
                      {g.name} ({g.specialty} · Y{g.year})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Day & Time */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("day")}
                </label>
                <select
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {workingDays.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("time")}
                </label>
                <select
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {timeSlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Conflict Warnings */}
            {(teacherBusy || groupBusy) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                {teacherBusy ? t("teacherBusyWarning") : t("groupBusyWarning")}
              </div>
            )}

            {/* Free Rooms */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("freeRooms")}
                </label>
                <span className="text-[11px] font-medium text-slate-500">
                  {loadingRooms
                    ? t("checkingRooms")
                    : `${freeRooms.length} ${t("roomsAvailable")}`}
                </span>
              </div>

              {loadingRooms ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  {t("checkingRooms")}
                </div>
              ) : freeRooms.length === 0 ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {t("noFreeRooms")}
                </div>
              ) : (
                <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                  {freeRooms.map((r) => {
                    const selected = String(r.id) === roomId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRoomId(String(r.id))}
                        className={`flex cursor-pointer flex-col items-start rounded-xl border p-2.5 text-start transition ${
                          selected
                            ? "border-blue-600 bg-blue-50 ring-2 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/50"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70"
                        }`}
                      >
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {r.code}
                        </span>
                        <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {r.type} · {r.capacity} {t("seats")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Reason */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("reasonLabel")}
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("reasonPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t("cancel")}
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  loadingRooms ||
                  freeRooms.length === 0 ||
                  !roomId ||
                  teacherBusy ||
                  groupBusy
                }
                className="cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? t("submitting") : t("validate")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
