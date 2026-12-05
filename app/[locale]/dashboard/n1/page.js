"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import {
  ALL_WEEK_DAYS,
  calculateMaxWeeklyCapacity,
  generateWorkingTimeSlots } from "@/lib/timetable";
import { ProgresSyncCard } from "@/components/ProgresSyncCard";
import { ReasonModal } from "@/components/ReasonModal";
import { RoomOccupancyHeatmap } from "@/components/RoomOccupancyHeatmap";

const YEARS = [1, 2, 3];
const SPECIALTIES = ["CS", "Math"];

const STATUS_STYLES = {
  Validated: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  DRAFT: "bg-amber-50 text-amber-700 border-amber-200",
  UNASSIGNED: "bg-slate-100 text-slate-700 border-slate-300",
  CANCELLED: "bg-red-50 text-red-700 border-red-200",
  Urgent: "bg-red-50 text-red-700 border-red-200" };

async function fetchJson(url) {
  const res = await fetch(url);
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(`Unexpected response from ${url} (HTTP ${res.status}).`);
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to load ${url}.`);
  }
  return data;
}

export default function N1DashboardPage() {
  const t = useTranslations("N1Dashboard");
  const [activeTab, setActiveTab] = useState("manual");
  const [sessions, setSessions] = useState([]);
  const [modules, setModules] = useState([]);
  const [groups, setGroups] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teachingAssignments, setTeachingAssignments] = useState([]);
  const [groupAssignments, setGroupAssignments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState(1);
  const [selectedSpecialty, setSelectedSpecialty] = useState("CS");
  const [moduleId, setModuleId] = useState("");
  const [type, setType] = useState("CM");
  const [groupId, setGroupId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [sessionCount, setSessionCount] = useState(1);
  const [day, setDay] = useState("Monday");
  const [time, setTime] = useState("08:00 - 09:30");
  const [roomId, setRoomId] = useState("");

  // Teaching Assignments Tab state
  const [assignModuleId, setAssignModuleId] = useState("");
  const [assignType, setAssignType] = useState("TD");
  const [assignTeacherIds, setAssignTeacherIds] = useState([]);
  const [isAssigning, setIsAssigning] = useState(false);

  // Global Timetable Settings state
  const [config, setConfig] = useState({
    department: "Computer Science",
    academicYear: "2025-2026",
    semester: "S1",
    workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    startTime: "08:00",
    endTime: "17:00",
    sessionDuration: 90,
    breakDuration: 10,
    lunchDuration: 60 });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // AI Modal & Wizard state
  const [selectedRoomIds, setSelectedRoomIds] = useState([]);
  const [preferences, setPreferences] = useState({
    preferMorning: true,
    minimizeGaps: true,
    balanceWorkload: true });
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Edit Session Modal state
  const [editingSession, setEditingSession] = useState(null);
  const [editDay, setEditDay] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editRoomId, setEditRoomId] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [viewMode, setViewMode] = useState("calendar");
  const [currentMode, setCurrentMode] = useState("NORMAL");
  const [filterYear, setFilterYear] = useState("1");
  const [filterSpecialty, setFilterSpecialty] = useState("CS");
  const [customSlots, setCustomSlots] = useState([]);
  const [isSlotsModalOpen, setIsSlotsModalOpen] = useState(false);
  const [draftSlots, setDraftSlots] = useState([]);
  const [isSavingSlots, setIsSavingSlots] = useState(false);
  const [teacherWishes, setTeacherWishes] = useState([]);
  const [loadingWishes, setLoadingWishes] = useState(false);

  const filteredModules = useMemo(
    () =>
      modules.filter(
        (m) => Number(m.year) === Number(selectedYear) && m.specialty === selectedSpecialty
      ),
    [modules, selectedYear, selectedSpecialty]
  );

  const filteredGroups = useMemo(
    () =>
      groups.filter(
        (g) => Number(g.year) === Number(selectedYear) && g.specialty === selectedSpecialty
      ),
    [groups, selectedYear, selectedSpecialty]
  );

  const filteredRooms = useMemo(() => {
    const available = rooms.filter((r) => r.status !== "MAINTENANCE");
    if (type === "CM") {
      return available.filter((r) => r.type === "AMPHI");
    }
    if (type === "TD") {
      return available.filter((r) => r.type === "SMALL");
    }
    return available.filter((r) => r.type === "LAB" || r.type === "SMALL");
  }, [rooms, type]);

  const editCompatibleRooms = useMemo(() => {
    const available = rooms.filter((r) => r.status !== "MAINTENANCE");
    const sType = editingSession?.type;
    if (sType === "CM") return available.filter((r) => r.type === "AMPHI");
    if (sType === "TD") return available.filter((r) => r.type === "SMALL");
    if (sType === "TP") return available.filter((r) => r.type === "LAB" || r.type === "SMALL");
    return available;
  }, [rooms, editingSession]);

  const effectiveModuleId = useMemo(() => {
    if (filteredModules.some((m) => String(m.id) === moduleId)) return moduleId;
    return filteredModules[0] ? String(filteredModules[0].id) : "";
  }, [filteredModules, moduleId]);

  const effectiveGroupId = useMemo(() => {
    if (type === "CM") return "";
    if (filteredGroups.some((g) => String(g.id) === groupId)) return groupId;
    return filteredGroups[0] ? String(filteredGroups[0].id) : "";
  }, [filteredGroups, groupId, type]);

  const availableDays = useMemo(
    () =>
      config.workingDays.length > 0
        ? config.workingDays
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    [config.workingDays]
  );

  const availableSpecialties = useMemo(() => {
    const set = new Set(SPECIALTIES);
    for (const m of modules) {
      if (m.specialty) set.add(m.specialty);
    }
    for (const g of groups) {
      if (g.specialty) set.add(g.specialty);
    }
    return Array.from(set).sort();
  }, [modules, groups]);

  const availableTimeSlots = useMemo(() => {
    if (currentMode !== "NORMAL" && customSlots.length > 0) {
      return customSlots.map((s) => `${s.startTime} - ${s.endTime}`);
    }
    return generateWorkingTimeSlots(config.startTime, config.endTime, {
      sessionDuration: config.sessionDuration,
      breakDuration: config.breakDuration,
      lunchDuration: config.lunchDuration }).map((s) => s.time);
  }, [
    currentMode,
    customSlots,
    config.startTime,
    config.endTime,
    config.sessionDuration,
    config.breakDuration,
    config.lunchDuration,
  ]);

  const visibleSessions = useMemo(
    () =>
      sessions.filter((s) => {
        if ((s.mode || "NORMAL") !== currentMode) return false;
        // Hide sessions scheduled outside the configured working days or working hours
        if (s.day && !availableDays.includes(s.day)) return false;
        if (s.time && availableTimeSlots.length > 0 && !availableTimeSlots.includes(s.time)) {
          return false;
        }
        const sYear = s.module?.year ?? s.group?.year;
        const sSpecialty = s.module?.specialty ?? s.group?.specialty;
        if (filterYear !== "ALL" && Number(sYear) !== Number(filterYear)) {
          return false;
        }
        if (filterSpecialty !== "ALL" && sSpecialty !== filterSpecialty) {
          return false;
        }
        return true;
      }),
    [sessions, currentMode, availableDays, availableTimeSlots, filterYear, filterSpecialty]
  );

  // Strictly show only the configured working time slots (never expand with out-of-hours slots)
  const calendarTimeSlots = availableTimeSlots;

  const maxWeeklyCapacity = useMemo(
    () =>
      calculateMaxWeeklyCapacity(
        config.startTime,
        config.endTime,
        config.workingDays.length,
        {
          sessionDuration: config.sessionDuration,
          breakDuration: config.breakDuration,
          lunchDuration: config.lunchDuration }
      ),
    [
      config.startTime,
      config.endTime,
      config.workingDays.length,
      config.sessionDuration,
      config.breakDuration,
      config.lunchDuration,
    ]
  );

  const effectiveDay = useMemo(() => {
    if (day === "") return "";
    if (availableDays.includes(day)) return day;
    return availableDays[0] || "";
  }, [availableDays, day]);

  const effectiveTime = useMemo(() => {
    if (time === "") return "";
    if (availableTimeSlots.includes(time)) return time;
    return availableTimeSlots[0] || "";
  }, [availableTimeSlots, time]);

  const effectiveRoomId = useMemo(() => {
    if (roomId === "") return "";
    if (filteredRooms.some((r) => String(r.id) === roomId)) return roomId;
    return filteredRooms[0] ? String(filteredRooms[0].id) : "";
  }, [filteredRooms, roomId]);

  const loadSessionsData = useCallback(
    async (modeOverride) => {
      const targetMode = modeOverride || currentMode;
      const token = localStorage.getItem("pui_token");
      const role = localStorage.getItem("pui_role") || "N1";
      const res = await fetch(
        `/api/sessions?mode=${encodeURIComponent(targetMode)}`,
        {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}) } }
      );

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          `Unexpected response from /api/sessions (HTTP ${res.status}).`
        );
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || data.message || "Failed to load timetable sessions."
        );
      }

      return Array.isArray(data) ? data : data.sessions || [];
    },
    [currentMode]
  );

  const fetchSlotsForMode = useCallback(async (mode, dept) => {
    const res = await fetch(
      `/api/timetable/slots?mode=${encodeURIComponent(mode)}&departmentId=${encodeURIComponent(
        dept || "Computer Science"
      )}`
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to load mode time slots.");
    }
    return Array.isArray(data.slots) ? data.slots : [];
  }, []);

  const handleSwitchMode = async (nextMode) => {
    if (nextMode === currentMode) return;
    setCurrentMode(nextMode);
    try {
      const [list, slots] = await Promise.all([
        loadSessionsData(nextMode),
        fetchSlotsForMode(nextMode, config.department),
      ]);
      setSessions(list);
      setCustomSlots(slots);
    } catch (err) {
      toast.error(err.message || `Failed to switch to ${nextMode} mode.`);
    }
  };

  const openSlotsEditorModal = () => {
    setDraftSlots(
      customSlots.length > 0
        ? customSlots.map((s) => ({
            startTime: s.startTime,
            endTime: s.endTime }))
        : [{ startTime: "08:30", endTime: "09:15" }]
    );
    setIsSlotsModalOpen(true);
  };

  const handleSaveCustomSlots = async (e) => {
    e.preventDefault();
    setIsSavingSlots(true);
    try {
      const res = await fetch("/api/timetable/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: currentMode,
          departmentId: config.department,
          slots: draftSlots }) });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save custom time slots.");
      }
      setCustomSlots(Array.isArray(data.slots) ? data.slots : []);
      setIsSlotsModalOpen(false);
      toast.success(`${currentMode} time slots updated.`);
    } catch (err) {
      toast.error(err.message || "Unable to save time slots.");
    } finally {
      setIsSavingSlots(false);
    }
  };

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await loadSessionsData();
      setSessions(list);
    } catch (err) {
      toast.error(err.message || "Unable to fetch sessions from the server.");
    } finally {
      setLoading(false);
    }
  }, [loadSessionsData]);

  const refreshAssignments = useCallback(async () => {
    const data = await fetchJson("/api/assignments");
    setTeachingAssignments(data.teachingAssignments || []);
    setGroupAssignments(data.groupAssignments || []);
  }, []);

  const fetchTeacherWishes = useCallback(async () => {
    setLoadingWishes(true);
    try {
      const res = await fetch("/api/wishes/all", {
        headers: { } });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load teacher wishes.");
      }
      setTeacherWishes(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || "Unable to load teacher wishes.");
    } finally {
      setLoadingWishes(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      loadSessionsData(),
      fetchJson("/api/modules"),
      fetchJson("/api/groups"),
      fetchJson("/api/rooms"),
      fetchJson("/api/teachers"),
      fetchJson("/api/assignments"),
      fetchJson("/api/config"),
      fetch("/api/wishes/all", { headers: { } }).then((r) =>
        r.ok ? r.json() : []
      ),
    ])
      .then(
        ([
          sessionList,
          moduleList,
          groupList,
          roomList,
          teacherList,
          assignmentData,
          configData,
          wishesList,
        ]) => {
          if (!active) return;
          const profileDept =
            localStorage.getItem("pui_department") ||
            configData?.department ||
            "Computer Science";
          setConfig({
            department: profileDept,
            academicYear: configData?.academicYear || "2025-2026",
            semester: configData?.semester || "S1",
            workingDays:
              Array.isArray(configData?.workingDays) && configData.workingDays.length > 0
                ? configData.workingDays
                : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            startTime: configData?.startTime || "08:00",
            endTime: configData?.endTime || "17:00",
            sessionDuration: configData?.sessionDuration ?? 90,
            breakDuration: configData?.breakDuration ?? 10,
            lunchDuration: configData?.lunchDuration ?? 60 });
          setSessions(sessionList);
          setModules(Array.isArray(moduleList) ? moduleList : []);
          setGroups(Array.isArray(groupList) ? groupList : []);
          setRooms(Array.isArray(roomList) ? roomList : []);
          setTeachers(Array.isArray(teacherList) ? teacherList : []);
          setTeachingAssignments(assignmentData.teachingAssignments || []);
          setGroupAssignments(assignmentData.groupAssignments || []);
          setTeacherWishes(Array.isArray(wishesList) ? wishesList : []);

          if (Array.isArray(moduleList) && moduleList.length > 0) {
            setModuleId(String(moduleList[0].id));
            setAssignModuleId(String(moduleList[0].id));
          }
          if (Array.isArray(groupList) && groupList.length > 0) {
            setGroupId(String(groupList[0].id));
          }
          if (Array.isArray(roomList) && roomList.length > 0) {
            const availableList = roomList.filter((r) => r.status !== "MAINTENANCE");
            setSelectedRoomIds(availableList.map((r) => r.id));
            if (availableList.length > 0) {
              setRoomId(String(availableList[0].id));
            }
          }
          if (Array.isArray(teacherList) && teacherList.length > 0) {
            setTeacherId(String(teacherList[0].id));
          }
        }
      )
      .catch((err) => {
        if (active) {
          toast.error(err.message || "Unable to load dashboard data from the server.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadSessionsData]);

  useEffect(() => {
    let active = true;
    fetch("/api/attendance/auto-detect", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Number(data.count) > 0) {
          loadSessionsData()
            .then((list) => {
              if (active) setSessions(list);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        // Ignore transient auto-detect errors
      });

    return () => {
      active = false;
    };
  }, [loadSessionsData]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setIsSavingConfig(true);

    try {
      const res = await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config) });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save timetable settings.");
      }

      localStorage.setItem("pui_timetable_config", JSON.stringify(data));
      toast.success("Global timetable settings saved.");
    } catch (err) {
      toast.error(err.message || "Unable to save timetable settings.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  const toggleWorkingDay = (dayName) => {
    setConfig((prev) => {
      const exists = prev.workingDays.includes(dayName);
      const nextDays = exists
        ? prev.workingDays.filter((d) => d !== dayName)
        : ALL_WEEK_DAYS.filter((d) => d === dayName || prev.workingDays.includes(d));
      return { ...prev, workingDays: nextDays };
    });
  };

  const toggleSelectedRoom = (id) => {
    setSelectedRoomIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openAiModal = () => {
    if (selectedRoomIds.length === 0) {
      toast.error("Please select at least one available room for AI generation.");
      return;
    }
    setIsAiModalOpen(true);
  };

  const handleGenerateWeek = async () => {
    setIsGenerating(true);

    try {
      const res = await fetch("/api/sessions/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academicYear: config.academicYear,
          semester: config.semester,
          department: config.department,
          mode: currentMode,
          workingDays: config.workingDays,
          startTime: config.startTime,
          endTime: config.endTime,
          sessionDuration: config.sessionDuration,
          breakDuration: config.breakDuration,
          lunchDuration: config.lunchDuration,
          selectedRoomIds,
          preferences }) });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions/generate (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.message || "AI batch schedule generation failed.");
      }

      setIsAiModalOpen(false);
      toast.success(data.message || "AI successfully generated the weekly draft schedule.");
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to connect to the AI scheduler.");
    } finally {
      setIsGenerating(false);
    }
  };

  const unassignedCount = sessions.filter((s) => s.status === "UNASSIGNED").length;
  const hasModuleAssignment =
    effectiveModuleId &&
    (teachingAssignments.some((ta) => String(ta.moduleId) === effectiveModuleId) ||
      groupAssignments.some((ga) => String(ga.moduleId) === effectiveModuleId));
  const availableRoomsCount = rooms.filter((r) => r.status !== "MAINTENANCE").length;
  const maintenanceRoomsCount = rooms.filter((r) => r.status === "MAINTENANCE").length;

  const handlePublishTimetable = async () => {
    if (unassignedCount > 0) {
      toast.error(
        "Cannot publish: You have unassigned sessions that need AI generation or manual placement first."
      );
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to publish? This locks the drafts."
    );
    if (!confirmed) return;

    setIsPublishing(true);

    try {
      const res = await fetch("/api/sessions/publish", {
        method: "PATCH" });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions/publish (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to publish timetable.");
      }

      toast.success(data.message || "Timetable published successfully.");
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to publish timetable.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleClearAll = async () => {
    const confirmed = window.confirm(
      "WARNING: Are you sure you want to delete ALL sessions? This action cannot be undone."
    );
    if (!confirmed) return;

    setIsClearing(true);

    try {
      const res = await fetch("/api/sessions/clear", {
        method: "DELETE" });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions/clear (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to clear all sessions.");
      }

      toast.success(data.message || "All sessions cleared.");
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to clear all sessions.");
    } finally {
      setIsClearing(false);
    }
  };

  const handleDownloadPdf = () => {
    const element = document.getElementById("timetable-export");
    if (!element) {
      toast.error("Switch to Calendar View to print or save as PDF.");
      return;
    }
    window.print();
  };

  const openEditModal = (session) => {
    if (session.status === "PUBLISHED") {
      toast("Published sessions are locked and cannot be edited.");
      return;
    }
    setEditingSession(session);
    setEditDay(session.day || availableDays[0] || "");
    setEditTime(session.time || availableTimeSlots[0] || "");
    setEditRoomId(session.roomId ? String(session.roomId) : "");
  };

  const [pendingEditReasonOpen, setPendingEditReasonOpen] = useState(false);

  const submitSessionEdit = async (reason = "") => {
    if (!editingSession || !editDay || !editTime || !editRoomId) {
      toast.error("Please select a Day, Time, and Room.");
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await fetch(`/api/sessions/${editingSession.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day: editDay,
          time: editTime,
          roomId: Number(editRoomId),
          ...(reason ? { reason } : {}),
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions/${editingSession.id} (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (res.status === 400 && data?.code === "REASON_REQUIRED") {
        setPendingEditReasonOpen(true);
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to update session.");
      }

      setPendingEditReasonOpen(false);
      setEditingSession(null);
      toast.success("Session updated successfully!");
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to update session.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (editingSession?.status === "PUBLISHED") {
      setPendingEditReasonOpen(true);
      return;
    }
    await submitSessionEdit("");
  };

  const handleScheduleMakeup = (session) => {
    setActiveTab("manual");
    if (session.module?.year) setSelectedYear(Number(session.module.year));
    if (session.module?.specialty) setSelectedSpecialty(session.module.specialty);
    if (session.moduleId) setModuleId(String(session.moduleId));
    setType(session.type || "CM");
    setGroupId(session.groupId ? String(session.groupId) : "");
    if (session.teacherId) setTeacherId(String(session.teacherId));
    setDay("");
    setTime("");
    setRoomId("");

    toast.success("Makeup form pre-filled. Choose a new Day, Time, and Room.");
    document.getElementById("timetable")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleDeleteSession = async (session) => {
    if (session.status === "PUBLISHED") return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this session?"
    );
    if (!confirmed) return;

    setDeletingId(session.id);

    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "DELETE" });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions/${session.id} (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to delete session.");
      }

      toast.success(data.message || "Session deleted successfully.");
      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Unable to delete session.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    const isCm = type === "CM";
    if (!effectiveModuleId || !teacherId || !effectiveDay || !effectiveTime || !effectiveRoomId || (!isCm && !effectiveGroupId)) {
      toast.error("Please fill in all required fields for manual scheduling.");
      return;
    }

    if (sessions.length + 1 > maxWeeklyCapacity) {
      toast.error("Weekly capacity exceeded. Reduce sessions or add more working days.");
      return;
    }

    setIsSubmitting(true);

    try {
      const token = localStorage.getItem("pui_token");
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          moduleId: Number(effectiveModuleId),
          type,
          groupId: isCm ? null : Number(effectiveGroupId),
          teacherId: Number(teacherId),
          academicYear: config.academicYear,
          semester: config.semester,
          mode: currentMode,
          day: effectiveDay,
          time: effectiveTime,
          roomId: Number(effectiveRoomId),
          status: "DRAFT" }) });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/sessions (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || data.message || `Failed to create session (HTTP ${res.status}).`
        );
      }

      const selectedModule = modules.find((m) => String(m.id) === effectiveModuleId);
      const selectedRoom = rooms.find((r) => String(r.id) === effectiveRoomId);

      toast.success(
        `Session "${selectedModule?.name || "Selected Module"} (${type})" scheduled for ${effectiveDay} at ${effectiveTime} in ${selectedRoom?.code || effectiveRoomId}.`
      );

      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Failed to create session.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAiDemandSubmit = async (e) => {
    e.preventDefault();
    if (!effectiveModuleId) {
      toast.error("Please select a module.");
      return;
    }

    const count = Math.min(5, Math.max(1, Number(sessionCount) || 1));
    const estimatedNewSessions =
      type === "CM" ? count : count * Math.max(1, filteredGroups.length);

    if (sessions.length + estimatedNewSessions > maxWeeklyCapacity) {
      toast.error("Weekly capacity exceeded. Reduce sessions or add more working days.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/sessions/queue-unassigned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: Number(effectiveModuleId),
          type,
          year: Number(selectedYear),
          specialty: selectedSpecialty,
          academicYear: config.academicYear,
          semester: config.semester,
          mode: currentMode,
          count }) });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          `Unexpected response from /api/sessions/queue-unassigned (HTTP ${res.status}).`
        );
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || data.message || `Failed to queue sessions (HTTP ${res.status}).`
        );
      }

      toast.success("Sessions queued successfully! Ready for AI generation.");

      await fetchSessions();
    } catch (err) {
      toast.error(err.message || "Failed to queue unassigned sessions.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleAssignTeacher = (id) => {
    setAssignTeacherIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveAssignments = async (e) => {
    e.preventDefault();
    if (!assignModuleId || assignTeacherIds.length === 0) {
      toast.error("Please select a module and at least one teacher.");
      return;
    }

    setIsAssigning(true);

    try {
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: Number(assignModuleId),
          type: assignType,
          teacherIds: assignTeacherIds }) });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Unexpected response from /api/assignments (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to save assignments.");
      }

      toast.success(data.message || "Teaching assignments saved.");
      await refreshAssignments();
    } catch (err) {
      toast.error(err.message || "Unable to save teaching assignments.");
    } finally {
      setIsAssigning(false);
    }
  };

  const handleDeleteGroupAssignment = async (id) => {
    if (!window.confirm("Are you sure you want to delete this group assignment?")) {
      return;
    }

    try {
      const res = await fetch(`/api/group-assignments/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete group assignment.");
      }
      toast.success(data.message || "Group assignment deleted.");
      await refreshAssignments();
    } catch (err) {
      toast.error(err.message || "Unable to delete group assignment.");
    }
  };

  const handleDeleteTeachingAssignment = async (id) => {
    if (!window.confirm("Are you sure you want to delete this teaching assignment?")) {
      return;
    }

    try {
      const res = await fetch(`/api/teaching-assignments/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete teaching assignment.");
      }
      toast.success(data.message || "Teaching assignment deleted.");
      await refreshAssignments();
    } catch (err) {
      toast.error(err.message || "Unable to delete teaching assignment.");
    }
  };

  const capacityPercent =
    maxWeeklyCapacity > 0
      ? Math.min(100, Math.round((sessions.length / maxWeeklyCapacity) * 100))
      : 0;

  return (
    <div className="space-y-8">
      {/* Custom Time Grid Editor Modal (RAMADAN / EXAM) */}
      {isSlotsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {currentMode} Mode
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Configure Custom Time Slots
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Customize start and end times used by the calendar and AI solver for {currentMode}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSlotsModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close slots modal"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveCustomSlots} className="space-y-4">
              <div className="max-h-72 space-y-2.5 overflow-y-auto pe-1">
                {draftSlots.map((slot, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <span className="w-12 text-xs font-semibold text-slate-500">
                      Slot {idx + 1}
                    </span>
                    <input
                      type="time"
                      required
                      value={slot.startTime}
                      onChange={(e) =>
                        setDraftSlots((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, startTime: e.target.value } : item
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                    <span className="text-xs text-slate-400">to</span>
                    <input
                      type="time"
                      required
                      value={slot.endTime}
                      onChange={(e) =>
                        setDraftSlots((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, endTime: e.target.value } : item
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={draftSlots.length <= 1}
                      onClick={() =>
                        setDraftSlots((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="ms-auto cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setDraftSlots((prev) => [
                      ...prev,
                      { startTime: "12:00", endTime: "13:00" },
                    ])
                  }
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  + Add Slot
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSlotsModalOpen(false)}
                    className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSlots}
                    className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isSavingSlots ? "Saving..." : "Save Time Slots"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Session Modal */}
      {editingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  Edit Session #{editingSession.id}
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Update Schedule Slot
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                aria-label="Close edit modal"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Read-only session details */}
            <div className="mb-5 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700">
              <p>
                <span className="font-semibold text-slate-900">Module:</span>{" "}
                {editingSession.module?.name || `Module #${editingSession.moduleId}`} ({editingSession.type})
              </p>
              <p>
                <span className="font-semibold text-slate-900">Group:</span>{" "}
                {editingSession.group?.name || "All Groups / Promotion"}
              </p>
              <p>
                <span className="font-semibold text-slate-900">Teacher:</span>{" "}
                {editingSession.teacher?.name || `Teacher #${editingSession.teacherId}`}
              </p>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Day
                </label>
                <select
                  required
                  value={editDay}
                  onChange={(e) => setEditDay(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {availableDays.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Time
                </label>
                <select
                  required
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {availableTimeSlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Room
                </label>
                <select
                  required
                  value={editRoomId}
                  onChange={(e) => setEditRoomId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="" disabled>
                    Select a room
                  </option>
                  {editCompatibleRooms.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      {rm.code} ({rm.type} · cap {rm.capacity})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isSavingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Generator Modal */}
      {isAiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  Google OR-Tools CP-SAT
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  AI Weekly Timetable Generator
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Configure scheduling parameters before optimizing room types and year/specialty constraints.
                </p>
              </div>
              {!isGenerating && (
                <button
                  type="button"
                  onClick={() => setIsAiModalOpen(false)}
                  aria-label="Close modal"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {isGenerating ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                <p className="text-sm font-semibold text-slate-900">
                  Google OR-Tools is optimizing constraints...
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Enforcing AMPHI/SMALL/LAB matching, promotion CM blocks, and room capacities.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700">
                  <p className="mb-2 font-semibold uppercase tracking-wider text-slate-500">
                    Active Global Settings
                  </p>
                  <div className="space-y-1">
                    <p>
                      <span className="font-semibold">Academic Year:</span> {config.academicYear} ({config.semester})
                    </p>
                    <p>
                      <span className="font-semibold">Working Days:</span> {config.workingDays.join(", ")}
                    </p>
                    <p>
                      <span className="font-semibold">Working Hours:</span> {config.startTime} – {config.endTime} ({availableTimeSlots.length} slot(s)/day)
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAiModalOpen(false)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateWeek}
                    className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2"
                  >
                    Start Generation
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t("subtitle")}
          </p>
        </div>
        <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          {config.academicYear} · {config.semester}
        </span>
      </div>

      {/* National System (PROGRES) Integration Card */}
      <ProgresSyncCard
        onSynced={async () => {
          try {
            const refreshedGroups = await fetchJson("/api/groups");
            if (Array.isArray(refreshedGroups)) setGroups(refreshedGroups);
          } catch {
            // ignore refresh error
          }
        }}
      />

      {/* 3-Way Timetable Mode Switcher (RG-02 / E-00) */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {[
          { id: "NORMAL", label: t("modes.normal") },
          { id: "RAMADAN", label: t("modes.ramadan") },
          { id: "EXAM", label: t("modes.exam") },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => handleSwitchMode(m.id)}
            className={`flex-1 cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              currentMode === m.id
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Global Timetable Settings Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {t("settings.title")} ({currentMode})
            </h2>
            <p className="text-xs text-slate-500">
              {t("settings.subtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex w-fit items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {availableTimeSlots.length} {t("settings.slotsPerDay")}
              {currentMode === "NORMAL" ? ` ${t("settings.readOnly")}` : ""}
            </span>
            {currentMode !== "NORMAL" && (
              <button
                type="button"
                onClick={openSlotsEditorModal}
                className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
              >
                {t("settings.configureSlots")}
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.dept")}
              </label>
              <input
                type="text"
                readOnly
                value={config.department}
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.year")}
              </label>
              <input
                type="text"
                required
                value={config.academicYear}
                onChange={(e) => setConfig((prev) => ({ ...prev, academicYear: e.target.value }))}
                placeholder="2025-2026"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.semester")}
              </label>
              <select
                value={config.semester}
                onChange={(e) => setConfig((prev) => ({ ...prev, semester: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="S1">S1</option>
                <option value="S2">S2</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.startTime")}
              </label>
              <input
                type="time"
                required
                value={config.startTime}
                onChange={(e) => setConfig((prev) => ({ ...prev, startTime: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.endTime")}
              </label>
              <input
                type="time"
                required
                value={config.endTime}
                onChange={(e) => setConfig((prev) => ({ ...prev, endTime: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.sessionDur")}
              </label>
              <input
                type="number"
                min={15}
                required
                value={config.sessionDuration}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    sessionDuration: Number(e.target.value) || 0 }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.breakDur")}
              </label>
              <input
                type="number"
                min={0}
                required
                value={config.breakDuration}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    breakDuration: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t("settings.lunchDur")}
              </label>
              <input
                type="number"
                min={0}
                required
                value={config.lunchDuration}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    lunchDuration: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-700">{t("settings.workingDays")}</p>
              <div className="flex flex-wrap gap-2">
                {ALL_WEEK_DAYS.map((dayName) => {
                  const checked = config.workingDays.includes(dayName);
                  return (
                    <label
                      key={dayName}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        checked
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWorkingDay(dayName)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      {dayName.slice(0, 3)}
                    </label>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingConfig}
              className="shrink-0 cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
            >
              {isSavingConfig ? t("settings.saving") : t("settings.save")}
            </button>
          </div>
        </form>

        {/* Dynamic Weekly Capacity Bar */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-700">
              {t("settings.weeklyCapacity")}: {sessions.length} / {maxWeeklyCapacity} {t("settings.slotsUsed")}
            </span>
            <span
              className={
                sessions.length > maxWeeklyCapacity
                  ? "text-red-600"
                  : sessions.length === maxWeeklyCapacity && maxWeeklyCapacity > 0
                  ? "text-amber-600"
                  : "text-blue-600"
              }
            >
              {capacityPercent}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                sessions.length > maxWeeklyCapacity
                  ? "bg-red-500"
                  : sessions.length === maxWeeklyCapacity && maxWeeklyCapacity > 0
                  ? "bg-amber-500"
                  : "bg-blue-600"
              }`}
              style={{ width: `${capacityPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Tabbed Interface */}
      <section
        id="timetable"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex flex-wrap border-b border-slate-200 px-6">
          <button
            type="button"
            onClick={() => setActiveTab("manual")}
            className={`cursor-pointer border-b-2 px-4 py-4 text-sm font-semibold transition ${
              activeTab === "manual"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t("tabs.manual")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-4 text-sm font-semibold transition ${
              activeTab === "ai"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>{t("tabs.ai")}</span>
            {unassignedCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                {unassignedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("assignments")}
            className={`cursor-pointer border-b-2 px-4 py-4 text-sm font-semibold transition ${
              activeTab === "assignments"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t("tabs.assignments")}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("wishes");
              fetchTeacherWishes();
            }}
            className={`cursor-pointer border-b-2 px-4 py-4 text-sm font-semibold transition ${
              activeTab === "wishes"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t("tabs.wishes")}
          </button>
        </div>

        <div className="p-6">
          {/* Year, Specialty, Academic Year & Semester Bar */}
          {(activeTab === "manual" || activeTab === "ai") && (
            <div className="mb-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Academic Year
                </label>
                <input
                  type="text"
                  readOnly
                  value={config.academicYear}
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Semester
                </label>
                <input
                  type="text"
                  readOnly
                  value={config.semester}
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Year
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {YEARS.map((yr) => (
                    <option key={yr} value={yr}>
                      Year {yr}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Specialty
                </label>
                <select
                  value={selectedSpecialty}
                  onChange={(e) => setSelectedSpecialty(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {SPECIALTIES.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {activeTab === "manual" && (
            <div>
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-slate-900">
                  {t("form.title")}
                </h2>
                <p className="text-sm text-slate-500">
                  {t("form.subtitle")}
                </p>
              </div>

              <form onSubmit={handleCreateSession} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.module")}
                  </label>
                  <select
                    required
                    value={effectiveModuleId}
                    onChange={(e) => setModuleId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {filteredModules.length === 0 ? (
                      <option value="">No modules for Year {selectedYear} {selectedSpecialty}</option>
                    ) : (
                      filteredModules.map((mod) => (
                        <option key={mod.id} value={mod.id}>
                          {mod.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.type")}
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
                    {t("form.group")}
                  </label>
                  <select
                    required={type !== "CM"}
                    disabled={type === "CM"}
                    value={effectiveGroupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    className={`w-full rounded-xl border px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                      type === "CM"
                        ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500"
                        : "border-slate-300 bg-white text-slate-900"
                    }`}
                  >
                    {type === "CM" ? (
                      <option value="">All Groups / Promotion</option>
                    ) : filteredGroups.length === 0 ? (
                      <option value="">No groups for Year {selectedYear} {selectedSpecialty}</option>
                    ) : (
                      filteredGroups.map((grp) => (
                        <option key={grp.id} value={grp.id}>
                          {grp.name} (size {grp.size})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.teacher")}
                  </label>
                  <select
                    required
                    value={teacherId}
                    onChange={(e) => setTeacherId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="" disabled>
                      Select a teacher
                    </option>
                    {teachers.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>
                        {teacher.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.day")}
                  </label>
                  <select
                    required
                    value={effectiveDay}
                    onChange={(e) => setDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="" disabled>
                      Select a day
                    </option>
                    {availableDays.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.time")}
                  </label>
                  <select
                    required
                    value={effectiveTime}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="" disabled>
                      Select a time slot
                    </option>
                    {availableTimeSlots.length === 0 ? (
                      <option value="">No slots fit Working Hours</option>
                    ) : (
                      availableTimeSlots.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.room")}
                  </label>
                  <select
                    required
                    value={effectiveRoomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="" disabled>
                      Select a room
                    </option>
                    {filteredRooms.length === 0 ? (
                      <option value="">No compatible rooms available</option>
                    ) : (
                      filteredRooms.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.code} ({rm.type} · cap {rm.capacity})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full cursor-pointer rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {isSubmitting ? t("form.submitting") : t("form.submit")}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === "ai" && (
            <div className="space-y-6">
              {/* Section 1: Data Readiness Checklist */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Step 1 · Data Readiness Checklist
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">Groups Selected</span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        filteredGroups.length > 0
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {filteredGroups.length > 0
                        ? `${filteredGroups.length} ready`
                        : "None found"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">Teaching Assignments</span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        hasModuleAssignment
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {hasModuleAssignment ? "Assigned" : "Missing"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">Rooms Available</span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        availableRoomsCount === 0
                          ? "border-red-200 bg-red-50 text-red-700"
                          : maintenanceRoomsCount > 0
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {availableRoomsCount === 0
                        ? "0 available"
                        : maintenanceRoomsCount > 0
                        ? `${availableRoomsCount} ok · ${maintenanceRoomsCount} maint.`
                        : `${availableRoomsCount} available`}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 2 · Queue Unassigned Session Demand
                </h2>
                <p className="mt-1 text-sm font-medium text-blue-700">
                  Select a module and type. The system will automatically generate the required sessions for ALL groups in this Year and Specialty, and the AI will find the best rooms and times.
                </p>
              </div>

              <form onSubmit={handleAiDemandSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Module
                  </label>
                  <select
                    required
                    value={effectiveModuleId}
                    onChange={(e) => setModuleId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {filteredModules.length === 0 ? (
                      <option value="">No modules for Year {selectedYear} {selectedSpecialty}</option>
                    ) : (
                      filteredModules.map((mod) => (
                        <option key={mod.id} value={mod.id}>
                          {mod.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t("form.type")}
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
                    Number of Sessions
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    required
                    value={sessionCount}
                    onChange={(e) => setSessionCount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="cursor-pointer rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSubmitting ? "Creating..." : "Create Unassigned Sessions"}
                  </button>
                </div>
              </form>

              {/* Section 2: Specific Room Selection */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Step 3 · Select Rooms for AI Generation ({selectedRoomIds.length} selected)
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {rooms.map((rm) => {
                    const isMaintenance = rm.status === "MAINTENANCE";
                    const isChecked = selectedRoomIds.includes(rm.id);
                    return (
                      <label
                        key={rm.id}
                        className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                          isMaintenance
                            ? "cursor-not-allowed border-red-200 bg-red-50/40 opacity-75"
                            : isChecked
                            ? "cursor-pointer border-blue-500 bg-blue-50/70"
                            : "cursor-pointer border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            disabled={isMaintenance}
                            checked={isChecked}
                            onChange={() => toggleSelectedRoom(rm.id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:cursor-not-allowed"
                          />
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{rm.code}</p>
                            <p className="text-xs text-slate-500">
                              {rm.type} · Capacity {rm.capacity}
                            </p>
                          </div>
                        </div>
                        {isMaintenance && (
                          <span className="rounded-full border border-red-200 bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            Maintenance
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: Optimization Preferences */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Step 4 · Optimization Preferences (Soft Constraints)
                </p>
                <div className="flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={preferences.preferMorning}
                      onChange={(e) =>
                        setPreferences((prev) => ({ ...prev, preferMorning: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Prefer Morning Sessions
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={preferences.minimizeGaps}
                      onChange={(e) =>
                        setPreferences((prev) => ({ ...prev, minimizeGaps: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Minimize Group Gaps
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={preferences.balanceWorkload}
                      onChange={(e) =>
                        setPreferences((prev) => ({ ...prev, balanceWorkload: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Balance Teacher Workload
                  </label>
                </div>
              </div>

              {/* Generate Entire Week CTA */}
              <div className="flex flex-col gap-4 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-white p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Ready to optimize {unassignedCount} unassigned session(s)?
                  </h3>
                  <p className="text-xs text-slate-600">
                    Uses {selectedRoomIds.length} selected room(s) with Google OR-Tools CP-SAT soft constraints.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAiModal}
                  disabled={unassignedCount === 0 || isGenerating}
                  title={
                    unassignedCount === 0
                      ? "Queue at least one UNASSIGNED session first."
                      : "Generate optimized schedule"
                  }
                  className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                >
                  ✨ Generate Entire Week with AI
                </button>
              </div>
            </div>
          )}

          {activeTab === "assignments" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Teaching &amp; Group Assignments
                </h2>
                <p className="text-sm text-slate-500">
                  Select a module, type, and teachers. Groups in the module&apos;s Year &amp; Specialty are evenly distributed among the selected teachers.
                </p>
              </div>

              <form onSubmit={handleSaveAssignments} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Module
                    </label>
                    <select
                      required
                      value={assignModuleId}
                      onChange={(e) => setAssignModuleId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      {modules.map((mod) => (
                        <option key={mod.id} value={mod.id}>
                          {mod.name} (Year {mod.year} · {mod.specialty})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Session Type
                    </label>
                    <select
                      value={assignType}
                      onChange={(e) => setAssignType(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="CM">CM (Lecture)</option>
                      <option value="TD">TD (Tutorial)</option>
                      <option value="TP">TP (Lab / Practical)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Select Teachers (Even Distribution for TD/TP)
                  </label>
                  <div className="flex flex-wrap gap-3">
                    {teachers.map((t) => {
                      const checked = assignTeacherIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                            checked
                              ? "border-blue-500 bg-blue-50 text-blue-800"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssignTeacher(t.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                          {t.name}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isAssigning}
                  className="cursor-pointer rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {isAssigning ? "Distributing..." : "Distribute & Save Assignments"}
                </button>
              </form>

              {/* Current Assignments Overview */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Group Assignments (TD / TP) — {groupAssignments.length}
                  </div>
                  <div className="divide-y divide-slate-100 bg-white text-sm">
                    {groupAssignments.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No group assignments yet.</p>
                    ) : (
                      groupAssignments.map((ga) => (
                        <div key={ga.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {ga.module?.name} ({ga.type})
                            </p>
                            <p className="text-xs text-slate-500">{ga.group?.name}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                              {ga.teacher?.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteGroupAssignment(ga.id)}
                              title="Delete group assignment"
                              aria-label="Delete group assignment"
                              className="cursor-pointer rounded-lg p-1.5 text-red-600 transition hover:bg-red-50 hover:text-red-700"
                            >
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Teaching Assignments (All) — {teachingAssignments.length}
                  </div>
                  <div className="divide-y divide-slate-100 bg-white text-sm">
                    {teachingAssignments.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No teaching assignments yet.</p>
                    ) : (
                      teachingAssignments.map((ta) => (
                        <div key={ta.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div>
                            <p className="font-semibold text-slate-900">{ta.module?.name}</p>
                            <p className="text-xs text-slate-500">{ta.type}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              {ta.teacher?.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteTeachingAssignment(ta.id)}
                              title="Delete teaching assignment"
                              aria-label="Delete teaching assignment"
                              className="cursor-pointer rounded-lg p-1.5 text-red-600 transition hover:bg-red-50 hover:text-red-700"
                            >
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "wishes" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {t("wishes.title")}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {t("wishes.subtitle")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchTeacherWishes}
                  className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {t("wishes.refresh")}
                </button>
              </div>

              {loadingWishes ? (
                <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  Loading teacher wishes...
                </div>
              ) : teacherWishes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No teachers found.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-start text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">{t("wishes.teacherName")}</th>
                        <th className="px-4 py-3">{t("wishes.choice1")}</th>
                        <th className="px-4 py-3">{t("wishes.choice2")}</th>
                        <th className="px-4 py-3">{t("wishes.choice3")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {teacherWishes.map((tw) => (
                        <tr key={tw.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {tw.name}
                              </span>
                              {!tw.submitted && (
                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                  {t("wishes.pending")}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">
                              {tw.email}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-800">
                            {tw.choice1 || (
                              <span className="text-xs italic text-slate-400">
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {tw.choice2 || (
                              <span className="text-xs italic text-slate-400">
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {tw.choice3 || (
                              <span className="text-xs italic text-slate-400">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Timetable Calendar / Table Section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              {t("schedule.title")} ({visibleSessions.length})
            </h2>
            {/* View Toggle */}
            <div className="no-print inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                aria-pressed={viewMode === "calendar"}
                onClick={() => setViewMode("calendar")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                  viewMode === "calendar"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t("schedule.calendarView")}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => setViewMode("table")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                  viewMode === "table"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t("schedule.tableView")}
              </button>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5">
            {viewMode === "calendar" && (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={loading}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                {t("schedule.downloadPdf")}
              </button>
            )}
            <button
              type="button"
              onClick={fetchSessions}
              disabled={loading}
              className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              disabled={isClearing || loading || sessions.length === 0}
              className="cursor-pointer rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isClearing ? "Clearing..." : t("schedule.clearSchedule")}
            </button>
            <button
              type="button"
              onClick={handlePublishTimetable}
              disabled={unassignedCount > 0 || isPublishing || loading}
              title={
                unassignedCount > 0
                  ? "Cannot publish: You have unassigned sessions that need AI generation or manual placement first."
                  : "Publish all draft sessions"
              }
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {isPublishing ? "Publishing..." : t("schedule.publishDrafts")}
            </button>
          </div>
        </div>

        {/* Year & Specialty Filter Bar */}
        <div className="no-print flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Filter Timetable:
          </span>
          <div className="flex items-center gap-2">
            <label htmlFor="n1-filter-year" className="text-xs font-semibold text-slate-700">
              {t("form.year")}:
            </label>
            <select
              id="n1-filter-year"
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">All Years</option>
              {YEARS.map((y) => (
                <option key={y} value={String(y)}>
                  Year {y}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="n1-filter-specialty" className="text-xs font-semibold text-slate-700">
              {t("form.specialty")}:
            </label>
            <select
              id="n1-filter-specialty"
              value={filterSpecialty}
              onChange={(e) => setFilterSpecialty(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">All Specialties</option>
              {availableSpecialties.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </div>
          {(filterYear !== "ALL" || filterSpecialty !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setFilterYear("ALL");
                setFilterSpecialty("ALL");
              }}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              Show All
            </button>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-500">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading timetable sessions...
          </div>
        ) : viewMode === "calendar" ? (
          <div className="overflow-x-auto bg-white">
            {unassignedCount > 0 && (
              <div className="no-print mx-5 mt-4 flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-800 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Unassigned Queue: {unassignedCount} session(s) waiting for AI
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className="w-fit cursor-pointer text-blue-700 underline hover:text-blue-900"
                >
                  View in Table View
                </button>
              </div>
            )}
            <div id="timetable-export" className="min-w-[820px] bg-white p-5">
              <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {config.department} — Weekly Timetable
                    {filterSpecialty !== "ALL" ? ` · ${filterSpecialty}` : ""}
                    {filterYear !== "ALL" ? ` · Year ${filterYear}` : ""}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Academic Year {config.academicYear} · Semester {config.semester}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-blue-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> CM
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> TD
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-purple-700">
                    <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> TP
                  </span>
                </div>
              </div>

              <div
                className="grid overflow-hidden rounded-xl border border-slate-200"
                style={{
                  gridTemplateColumns: `115px repeat(${availableDays.length}, minmax(140px, 1fr))` }}
              >
                {/* Header Row */}
                <div className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t("form.time")}
                </div>
                {availableDays.map((dayName) => (
                  <div
                    key={dayName}
                    className="border-b border-e border-slate-200 bg-slate-50 px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-slate-700 last:border-e-0"
                  >
                    {dayName}
                  </div>
                ))}

                {/* Time Slot Rows */}
                {calendarTimeSlots.map((slot) => (
                  <div key={slot} className="contents">
                    <div
                      dir="ltr"
                      className="flex items-center justify-center border-b border-e border-slate-200 bg-slate-50/60 px-2 py-4 text-center font-mono text-xs font-semibold text-slate-600"
                    >
                      {slot}
                    </div>
                    {availableDays.map((dayName) => {
                      const cellSessions = visibleSessions.filter(
                        (s) => s.day === dayName && s.time === slot
                      );
                      return (
                        <div
                          key={`${dayName}-${slot}`}
                          className="min-h-[96px] space-y-2 border-b border-e border-slate-200 bg-white p-2 last:border-e-0"
                        >
                          {cellSessions.map((session) => {
                            const isCancelled = session.status === "CANCELLED";
                            const cardColors = isCancelled
                              ? "border-red-200 bg-red-50 text-red-900 opacity-80"
                              : session.type === "CM"
                              ? "border-blue-200 bg-blue-50 text-blue-900 hover:border-blue-400"
                              : session.type === "TD"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-400"
                              : "border-purple-200 bg-purple-50 text-purple-900 hover:border-purple-400";

                            const statusDot =
                              session.status === "PUBLISHED"
                                ? "bg-emerald-500"
                                : session.status === "CANCELLED"
                                ? "bg-red-500"
                                : "bg-amber-400";

                            return (
                              <button
                                key={session.id}
                                type="button"
                                onClick={() => openEditModal(session)}
                                className={`w-full cursor-pointer rounded-xl border p-2.5 text-start shadow-2xs transition ${cardColors}`}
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
                                </p>
                                <p className="mt-0.5 truncate text-[11px] opacity-80">
                                  {session.room?.code || "Unassigned"} · {session.teacher?.name || "TBA"}
                                </p>
                              </button>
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
        ) : visibleSessions.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No scheduled sessions found for {currentMode} mode. Create one above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-start text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">Module</th>
                  <th className="px-6 py-3.5">Teacher</th>
                  <th className="px-6 py-3.5">Room</th>
                  <th className="px-6 py-3.5">Day</th>
                  <th className="px-6 py-3.5">Time</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleSessions.map((session) => {
                  const moduleLabel =
                    session.module?.name ||
                    (session.moduleId ? `Module ID: ${session.moduleId}` : session.module);
                  const groupLabel =
                    session.group?.name ||
                    (session.groupId ? `Group ID: ${session.groupId}` : "All Groups / Promotion");
                  const teacherLabel =
                    session.teacher?.name ||
                    (session.teacherId ? `Teacher ID: ${session.teacherId}` : session.teacher || "TBA");
                  const roomLabel =
                    session.room?.code ||
                    (session.roomId ? `Room ID: ${session.roomId}` : "Unassigned");
                  const statusLabel = session.status || "DRAFT";

                  return (
                    <tr key={session.id} className="transition hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900">{moduleLabel}</div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {[session.type, groupLabel].filter(Boolean).join(" · ")}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                        {teacherLabel}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-700">
                        {roomLabel}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.day || "TBD"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {session.time || "TBD"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_STYLES[statusLabel] || STATUS_STYLES.Pending
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-end">
                        <div className="inline-flex items-center justify-end gap-2">
                          {statusLabel === "CANCELLED" && (
                            <button
                              type="button"
                              onClick={() => handleScheduleMakeup(session)}
                              className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              Schedule Makeup
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(session)}
                            disabled={statusLabel === "PUBLISHED"}
                            title={
                              statusLabel === "PUBLISHED"
                                ? "Published sessions are locked"
                                : "Edit session day, time, or room"
                            }
                            aria-label={
                              statusLabel === "PUBLISHED"
                                ? "Published session cannot be edited"
                                : "Edit session"
                            }
                            className={`inline-flex items-center justify-center rounded-lg p-1.5 transition ${
                              statusLabel === "PUBLISHED"
                                ? "cursor-not-allowed text-slate-300"
                                : "cursor-pointer text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                            }`}
                          >
                            <svg
                              className="h-4 w-4"
                              fill="none"
                              viewBox="0 0 24 24"
                              strokeWidth={1.8}
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125"
                              />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(session)}
                            disabled={statusLabel === "PUBLISHED" || deletingId === session.id}
                            title={
                              statusLabel === "PUBLISHED"
                                ? "Published sessions are locked"
                                : "Delete session"
                            }
                            aria-label={
                              statusLabel === "PUBLISHED"
                                ? "Published session cannot be deleted"
                                : "Delete session"
                            }
                            className={`inline-flex items-center justify-center rounded-lg p-1.5 transition ${
                              statusLabel === "PUBLISHED"
                                ? "cursor-not-allowed text-slate-300"
                                : "cursor-pointer text-red-600 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                            }`}
                          >
                            <svg
                              className="h-4 w-4"
                              fill="none"
                              viewBox="0 0 24 24"
                              strokeWidth={1.8}
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
                              />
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

      {/* Campus Room Occupancy Heatmap */}
      <div className="no-print">
        <RoomOccupancyHeatmap />
      </div>

      <ReasonModal
        open={pendingEditReasonOpen}
        submitting={isSavingEdit}
        onCancel={() => setPendingEditReasonOpen(false)}
        onConfirm={(enteredReason) => submitSessionEdit(enteredReason)}
      />
    </div>
  );
}
