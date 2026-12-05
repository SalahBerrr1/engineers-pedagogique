"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { generateWorkingTimeSlots } from "@/lib/timetable";

const DEFAULT_CONFIG = {
  department: "Computer Science",
  academicYear: "2025-2026",
  semester: "S1",
  workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  startTime: "08:00",
  endTime: "17:00",
  sessionDuration: 90,
  breakDuration: 10,
  lunchDuration: 60,
};

const MODES = ["NORMAL", "RAMADAN", "EXAM"];

function matchesDepartment(session, selectedDept, departments) {
  if (!selectedDept || selectedDept === "ALL") return true;
  const target = selectedDept.toLowerCase();
  const modDept = String(session.module?.departement || "").toLowerCase();
  const modSpec = String(session.module?.specialty || "").toLowerCase();
  const grpSpec = String(session.group?.specialty || "").toLowerCase();

  if (modDept && (modDept === target || modDept.includes(target) || target.includes(modDept))) {
    return true;
  }

  const deptObj = departments.find(
    (d) => d.name.toLowerCase() === target || d.code.toLowerCase() === target
  );
  if (deptObj) {
    const code = deptObj.code.toLowerCase();
    const name = deptObj.name.toLowerCase();
    if (
      modSpec === code ||
      grpSpec === code ||
      name.includes(modSpec) ||
      (modSpec && name.startsWith(modSpec))
    ) {
      return true;
    }
  }

  return modSpec === target || grpSpec === target;
}

export function TimetablesExplorer({ showDepartmentFilter = false }) {
  const t = useTranslations("TimetablesExplorer");

  const [activeTab, setActiveTab] = useState("specialty");
  const [mode, setMode] = useState("NORMAL");
  const [loading, setLoading] = useState(true);

  const [sessions, setSessions] = useState([]);
  const [modules, setModules] = useState([]);
  const [groups, setGroups] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [config, setConfig] = useState(DEFAULT_CONFIG);

  // Filters: Specialty & Year tab
  const [selectedDepartment, setSelectedDepartment] = useState("ALL");
  const [selectedSpecialty, setSelectedSpecialty] = useState("CS");
  const [selectedYear, setSelectedYear] = useState("1");
  const [selectedGroupId, setSelectedGroupId] = useState("ALL");

  // Filters: Teacher tab
  const [teacherSearch, setTeacherSearch] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");

  // Filters: Room tab
  const [roomSearch, setRoomSearch] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");

  useEffect(() => {
    let active = true;

    const requests = [
      fetch("/api/sessions", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/modules", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/groups", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/teachers", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/rooms", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/config", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      showDepartmentFilter
        ? fetch("/api/departments", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ];

    Promise.all(requests)
      .then(([sessData, modData, grpData, teachData, roomData, cfgData, deptData]) => {
        if (!active) return;

        const sList = Array.isArray(sessData) ? sessData : [];
        const mList = Array.isArray(modData) ? modData : [];
        const gList = Array.isArray(grpData) ? grpData : [];
        const tList = Array.isArray(teachData) ? teachData : [];
        const rList = Array.isArray(roomData) ? roomData : [];
        const dList = Array.isArray(deptData?.departments) ? deptData.departments : [];

        setSessions(sList);
        setModules(mList);
        setGroups(gList);
        setTeachers(tList);
        setRooms(rList);
        setDepartments(dList);

        if (cfgData) {
          setConfig({
            ...DEFAULT_CONFIG,
            ...cfgData,
            workingDays:
              Array.isArray(cfgData.workingDays) && cfgData.workingDays.length > 0
                ? cfgData.workingDays
                : DEFAULT_CONFIG.workingDays,
          });
        }

        if (tList.length > 0) {
          setSelectedTeacherId(String(tList[0].id));
        }
        if (rList.length > 0) {
          setSelectedRoomId(String(rList[0].id));
        }
      })
      .catch(() => {
        if (active) toast.error(t("loadError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [showDepartmentFilter, t]);

  const departmentOptions = useMemo(() => {
    const names = new Set();
    for (const d of departments) {
      if (d.name) names.add(d.name);
    }
    for (const s of sessions) {
      if (s.module?.departement) names.add(s.module.departement);
    }
    return Array.from(names).sort();
  }, [departments, sessions]);

  const specialtyOptions = useMemo(() => {
    const set = new Set();
    for (const m of modules) {
      if (m.specialty) set.add(m.specialty);
    }
    for (const g of groups) {
      if (g.specialty) set.add(g.specialty);
    }
    return Array.from(set).sort();
  }, [modules, groups]);

  const yearOptions = useMemo(() => {
    const set = new Set([1, 2, 3]);
    for (const m of modules) {
      if (m.year) set.add(Number(m.year));
    }
    for (const g of groups) {
      if (g.year) set.add(Number(g.year));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [modules, groups]);

  const groupOptions = useMemo(() => {
    return groups.filter((g) => {
      if (selectedYear !== "ALL" && Number(g.year) !== Number(selectedYear)) return false;
      if (selectedSpecialty !== "ALL" && g.specialty !== selectedSpecialty) return false;
      return true;
    });
  }, [groups, selectedYear, selectedSpecialty]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((teacher) => teacher.name.toLowerCase().includes(q));
  }, [teachers, teacherSearch]);

  const effectiveTeacherId = useMemo(() => {
    if (filteredTeachers.some((x) => String(x.id) === selectedTeacherId)) {
      return selectedTeacherId;
    }
    return filteredTeachers[0] ? String(filteredTeachers[0].id) : "";
  }, [filteredTeachers, selectedTeacherId]);

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        String(r.type || "").toLowerCase().includes(q)
    );
  }, [rooms, roomSearch]);

  const effectiveRoomId = useMemo(() => {
    if (filteredRooms.some((x) => String(x.id) === selectedRoomId)) {
      return selectedRoomId;
    }
    return filteredRooms[0] ? String(filteredRooms[0].id) : "";
  }, [filteredRooms, selectedRoomId]);

  const effectiveGroupId = useMemo(() => {
    if (selectedGroupId === "ALL") return "ALL";
    if (groupOptions.some((g) => String(g.id) === selectedGroupId)) {
      return selectedGroupId;
    }
    return "ALL";
  }, [groupOptions, selectedGroupId]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if ((s.mode || "NORMAL") !== mode) return false;
      if (!s.day || !s.time) return false;

      if (activeTab === "specialty") {
        if (
          showDepartmentFilter &&
          !matchesDepartment(s, selectedDepartment, departments)
        ) {
          return false;
        }
        const sYear = s.module?.year ?? s.group?.year;
        const sSpec = s.module?.specialty ?? s.group?.specialty;
        if (selectedYear !== "ALL" && Number(sYear) !== Number(selectedYear)) {
          return false;
        }
        if (selectedSpecialty !== "ALL" && sSpec !== selectedSpecialty) {
          return false;
        }
        if (effectiveGroupId !== "ALL") {
          const isMatchingGroup = String(s.groupId) === effectiveGroupId;
          const isPromotionCm = s.groupId === null && s.type === "CM";
          if (!isMatchingGroup && !isPromotionCm) return false;
        }
        return true;
      }

      if (activeTab === "teacher") {
        if (!effectiveTeacherId) return false;
        return String(s.teacherId) === effectiveTeacherId;
      }

      if (activeTab === "room") {
        if (!effectiveRoomId) return false;
        return String(s.roomId) === effectiveRoomId;
      }

      return true;
    });
  }, [
    sessions,
    mode,
    activeTab,
    showDepartmentFilter,
    selectedDepartment,
    departments,
    selectedYear,
    selectedSpecialty,
    effectiveGroupId,
    effectiveTeacherId,
    effectiveRoomId,
  ]);

  const availableDays = useMemo(
    () =>
      Array.isArray(config.workingDays) && config.workingDays.length > 0
        ? config.workingDays
        : DEFAULT_CONFIG.workingDays,
    [config.workingDays]
  );

  const calendarTimeSlots = useMemo(
    () =>
      generateWorkingTimeSlots(config.startTime, config.endTime, {
        sessionDuration: config.sessionDuration,
        breakDuration: config.breakDuration,
        lunchDuration: config.lunchDuration,
      }).map((s) => s.time),
    [
      config.startTime,
      config.endTime,
      config.sessionDuration,
      config.breakDuration,
      config.lunchDuration,
    ]
  );

  const gridHeading = useMemo(() => {
    if (activeTab === "specialty") {
      const parts = [];
      if (showDepartmentFilter && selectedDepartment !== "ALL") {
        parts.push(selectedDepartment);
      }
      parts.push(selectedSpecialty === "ALL" ? t("allSpecialties") : selectedSpecialty);
      parts.push(selectedYear === "ALL" ? t("allYears") : `${t("year")} ${selectedYear}`);
      if (effectiveGroupId !== "ALL") {
        const grp = groups.find((g) => String(g.id) === effectiveGroupId);
        if (grp) parts.push(grp.name);
      }
      return parts.join(" · ");
    }
    if (activeTab === "teacher") {
      const teacher = teachers.find((x) => String(x.id) === effectiveTeacherId);
      return teacher ? `${t("teacherSchedule")}: ${teacher.name}` : t("noTeacherSelected");
    }
    const room = rooms.find((x) => String(x.id) === effectiveRoomId);
    return room
      ? `${t("roomSchedule")}: ${room.code} (${room.type} · ${room.capacity} ${t("seats")})`
      : t("noRoomSelected");
  }, [
    activeTab,
    showDepartmentFilter,
    selectedDepartment,
    selectedSpecialty,
    selectedYear,
    effectiveGroupId,
    groups,
    teachers,
    effectiveTeacherId,
    rooms,
    effectiveRoomId,
    t,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {showDepartmentFilter ? t("subtitleDean") : t("subtitleN1")}
          </p>
        </div>

        {/* Mode Selector */}
        <div className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === m
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {t(`mode_${m}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Explorer Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "specialty", label: t("tabSpecialty") },
          { id: "teacher", label: t("tabTeacher") },
          { id: "room", label: t("tabRoom") },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`cursor-pointer rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                isActive
                  ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {activeTab === "specialty" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {showDepartmentFilter && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("department")}
                </label>
                <select
                  value={selectedDepartment}
                  onChange={(e) => setSelectedDepartment(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="ALL">{t("allDepartments")}</option>
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("specialty")}
              </label>
              <select
                value={selectedSpecialty}
                onChange={(e) => setSelectedSpecialty(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="ALL">{t("allSpecialties")}</option>
                {specialtyOptions.map((spec) => (
                  <option key={spec} value={spec}>
                    {spec}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("year")}
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="ALL">{t("allYears")}</option>
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {t("year")} {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("group")}
              </label>
              <select
                value={effectiveGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="ALL">{t("allGroups")}</option>
                {groupOptions.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {activeTab === "teacher" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("searchTeacher")}
              </label>
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder={t("searchTeacherPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("selectTeacher")} ({filteredTeachers.length})
              </label>
              <select
                value={effectiveTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {filteredTeachers.length === 0 ? (
                  <option value="">{t("noMatchingTeacher")}</option>
                ) : (
                  filteredTeachers.map((teacher) => (
                    <option key={teacher.id} value={String(teacher.id)}>
                      {teacher.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}

        {activeTab === "room" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("searchRoom")}
              </label>
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder={t("searchRoomPlaceholder")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t("selectRoom")} ({filteredRooms.length})
              </label>
              <select
                value={effectiveRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {filteredRooms.length === 0 ? (
                  <option value="">{t("noMatchingRoom")}</option>
                ) : (
                  filteredRooms.map((r) => (
                    <option key={r.id} value={String(r.id)}>
                      {r.code} ({r.type} · {r.capacity} {t("seats")})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}
      </section>

      {/* Calendar Squares Grid */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-14 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {t("loading")}
          </div>
        ) : (
          <div className="overflow-x-auto bg-white dark:bg-slate-900">
            <div className="min-w-[820px] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {gridHeading}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {config.academicYear} · {config.semester} · {filteredSessions.length}{" "}
                    {t("sessionsCount")}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                    <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> CM
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> TD
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-purple-700 dark:text-purple-400">
                    <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> TP
                  </span>
                </div>
              </div>

              <div
                className="grid overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                style={{
                  gridTemplateColumns: `115px repeat(${availableDays.length}, minmax(140px, 1fr))`,
                }}
              >
                {/* Header Row */}
                <div className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  {t("time")}
                </div>
                {availableDays.map((dayName) => (
                  <div
                    key={dayName}
                    className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-slate-700 last:border-e-0 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200"
                  >
                    {dayName}
                  </div>
                ))}

                {/* Time Slot Rows */}
                {calendarTimeSlots.map((slot) => (
                  <div key={slot} className="contents">
                    <div
                      dir="ltr"
                      className="flex items-center justify-center border-b border-e border-slate-200 bg-slate-50/60 px-2 py-4 text-center font-mono text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-300"
                    >
                      {slot}
                    </div>
                    {availableDays.map((dayName) => {
                      const cellSessions = filteredSessions.filter(
                        (s) => s.day === dayName && s.time === slot
                      );
                      return (
                        <div
                          key={`${dayName}-${slot}`}
                          className="min-h-[96px] space-y-2 border-b border-e border-slate-200 bg-white p-2 last:border-e-0 dark:border-slate-800 dark:bg-slate-900"
                        >
                          {cellSessions.map((session) => {
                            const isCancelled =
                              session.status === "CANCELLED" ||
                              session.status === "TEACHER_ABSENT";
                            const cardColors = isCancelled
                              ? "border-red-200 bg-red-50 text-red-900 opacity-80"
                              : session.type === "CM"
                                ? "border-blue-200 bg-blue-50 text-blue-900"
                                : session.type === "TD"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                                  : "border-purple-200 bg-purple-50 text-purple-900";

                            const statusDot =
                              session.status === "PUBLISHED"
                                ? "bg-emerald-500"
                                : isCancelled
                                  ? "bg-red-500"
                                  : "bg-amber-400";

                            return (
                              <div
                                key={session.id}
                                className={`w-full rounded-xl border p-2.5 text-start shadow-2xs ${cardColors}`}
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <span className="line-clamp-1 text-xs font-bold">
                                    {session.module?.name || `Module #${session.moduleId}`}
                                  </span>
                                  <span
                                    title={session.status}
                                    className={`mt-1 h-2 w-2 shrink-0 rounded-full ${statusDot}`}
                                  />
                                </div>
                                <p className="mt-1 text-[11px] font-semibold opacity-90">
                                  {session.type} · {session.group?.name || "Promotion"}
                                  {session.module?.year ? ` (Y${session.module.year})` : ""}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] opacity-80">
                                  {session.room?.code || "Unassigned"} ·{" "}
                                  {session.teacher?.name || "TBA"}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
