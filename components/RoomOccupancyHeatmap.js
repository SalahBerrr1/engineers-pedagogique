"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

const ROOM_TYPES = ["ALL", "AMPHI", "SMALL", "LAB"];
const MODES = ["NORMAL", "RAMADAN", "EXAM"];

function getHeatClasses(pct) {
  if (pct === 0) {
    return "border-slate-200 bg-slate-50 text-slate-500 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400";
  }
  if (pct <= 35) {
    return "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300";
  }
  if (pct <= 70) {
    return "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300";
  }
  return "border-rose-200 bg-rose-100 text-rose-900 hover:border-rose-400 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200";
}

export function RoomOccupancyHeatmap() {
  const t = useTranslations("RoomHeatmap");

  const [mode, setMode] = useState("NORMAL");
  const [roomType, setRoomType] = useState("ALL");
  const [data, setData] = useState(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [selectedCell, setSelectedCell] = useState(null);
  const [error, setError] = useState("");

  const queryKey = `${mode}|${roomType}`;
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let active = true;
    fetch(
      `/api/analytics/room-heatmap?mode=${encodeURIComponent(mode)}&roomType=${encodeURIComponent(roomType)}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || t("loadError"));
        return json;
      })
      .then((json) => {
        if (!active) return;
        setError("");
        setData(json);
        setSelectedCell(null);
      })
      .catch((err) => {
        if (active) setError(err.message || t("loadError"));
      })
      .finally(() => {
        if (active) setLoadedKey(queryKey);
      });

    return () => {
      active = false;
    };
  }, [mode, roomType, queryKey, t]);

  const cellMap = useMemo(() => {
    const map = new Map();
    for (const c of data?.cells || []) {
      map.set(`${c.day}|${c.time}`, c);
    }
    return map;
  }, [data]);

  const days = data?.workingDays || [];
  const slots = data?.timeSlots || [];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-5 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t("title")}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t("subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Room Type Filter */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            {ROOM_TYPES.map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setRoomType(rt)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                  roomType === rt
                    ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                {rt === "ALL" ? t("allRooms") : rt}
              </button>
            ))}
          </div>

          {/* Mode Filter */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                  mode === m
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                {t(`mode_${m}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/30">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t("avgOccupancy")}
          </p>
          <p className="mt-1 text-xl font-bold text-blue-600 dark:text-blue-400">
            {loading ? "—" : `${data?.kpis?.avgOccupancyPct ?? 0}%`}
          </p>
          <p className="text-[11px] text-slate-500">
            {data?.totalRooms ?? 0} {t("activeRooms")}
            {data?.maintenanceCount ? ` · ${data.maintenanceCount} ${t("inMaintenance")}` : ""}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t("peakSlot")}
          </p>
          <p className="mt-1 truncate text-sm font-bold text-rose-600 dark:text-rose-400">
            {loading
              ? "—"
              : data?.kpis?.peakSlot
                ? `${data.kpis.peakSlot.day} · ${data.kpis.peakSlot.time}`
                : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {data?.kpis?.peakSlot ? `${data.kpis.peakSlot.occupancyPct}% ${t("occupied")}` : ""}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t("quietestSlot")}
          </p>
          <p className="mt-1 truncate text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {loading
              ? "—"
              : data?.kpis?.quietestSlot
                ? `${data.kpis.quietestSlot.day} · ${data.kpis.quietestSlot.time}`
                : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {data?.kpis?.quietestSlot
              ? `${data.kpis.quietestSlot.occupancyPct}% ${t("occupied")}`
              : ""}
          </p>
        </div>
      </div>

      {/* Heatmap Matrix */}
      <div className="p-5">
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700">
            {error}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {t("loading")}
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
              <span>{t("clickHint")}</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-slate-100" />
                  0%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                  1–35%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                  36–70%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                  71–100%
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div
                className="grid min-w-[640px] gap-1.5"
                style={{
                  gridTemplateColumns: `110px repeat(${days.length}, minmax(100px, 1fr))`,
                }}
              >
                <div className="px-2 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t("time")}
                </div>
                {days.map((d) => (
                  <div
                    key={d}
                    className="px-2 py-2 text-center text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                  >
                    {d}
                  </div>
                ))}

                {slots.map((slot) => (
                  <div key={slot} className="contents">
                    <div
                      dir="ltr"
                      className="flex items-center justify-center rounded-lg bg-slate-50 px-2 py-2 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800/50 dark:text-slate-300"
                    >
                      {slot}
                    </div>
                    {days.map((day) => {
                      const cell = cellMap.get(`${day}|${slot}`);
                      const pct = cell?.occupancyPct ?? 0;
                      const isSelected =
                        selectedCell?.day === day && selectedCell?.time === slot;

                      return (
                        <button
                          key={`${day}|${slot}`}
                          type="button"
                          onClick={() => setSelectedCell(cell || null)}
                          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2.5 transition ${getHeatClasses(
                            pct
                          )} ${isSelected ? "ring-2 ring-blue-600 ring-offset-1" : ""}`}
                        >
                          <span className="text-sm font-extrabold">{pct}%</span>
                          <span className="text-[10px] font-medium opacity-80">
                            {cell?.occupiedCount ?? 0}/{cell?.totalRooms ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Selected Slot Free Rooms Detail */}
            {selectedCell && (
              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {selectedCell.day} · {selectedCell.time} — {selectedCell.freeCount}{" "}
                    {t("freeRoomsAtSlot")} ({selectedCell.occupancyPct}% {t("occupied")})
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedCell(null)}
                    className="cursor-pointer text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {t("close")}
                  </button>
                </div>
                {selectedCell.freeRoomCodes.length === 0 ? (
                  <p className="mt-2 text-xs text-rose-700 dark:text-rose-300">
                    {t("noFreeRooms")}
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {selectedCell.freeRoomCodes.slice(0, 24).map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                      >
                        {r.code} ({r.type} · {r.capacity})
                      </span>
                    ))}
                    {selectedCell.freeRoomCodes.length > 24 && (
                      <span className="inline-flex items-center px-2 py-1 text-[11px] font-semibold text-slate-500">
                        +{selectedCell.freeRoomCodes.length - 24} {t("more")}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
