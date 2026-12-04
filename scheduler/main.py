from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Optional
from ortools.sat.python import cp_model
import uvicorn

app = FastAPI(title="PUI Timetable Solver")


# --- Data Models (What the Next.js backend will send us) ---
class SessionInput(BaseModel):
    id: int
    teacher_id: int
    group_id: Optional[int] = None
    group_size: int = 30
    type: str = "CM"
    year: int = 1
    specialty: str = "CS"


class RoomInput(BaseModel):
    id: int
    is_maintenance: bool
    capacity: int = 30
    roomType: str = "SMALL"


class TimeslotInput(BaseModel):
    id: int
    day: str
    time: str = ""
    is_morning: bool
    is_late_afternoon: bool = False


class PreferencesInput(BaseModel):
    prefer_morning: bool = True
    minimize_gaps: bool = True
    balance_workload: bool = True


class SolverRequest(BaseModel):
    sessions: List[SessionInput]
    rooms: List[RoomInput]
    timeslots: List[TimeslotInput]
    working_days: Optional[List[str]] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    preferences: PreferencesInput = PreferencesInput()


def is_room_compatible(session: SessionInput, room: RoomInput) -> bool:
    rtype = room.roomType.upper()
    stype = session.type.upper()

    # Hard Constraint: Room Type matching
    if stype == "CM" and rtype != "AMPHI":
        return False
    if stype == "TD" and rtype != "SMALL":
        return False
    if stype == "TP" and rtype != "LAB":
        return False

    # Hard Constraint: Capacity check for group sessions
    if session.group_id is not None and room.capacity < session.group_size:
        return False

    return True


# --- The Solver Endpoint ---
@app.post("/solve")
def solve_timetable(request: SolverRequest):
    model = cp_model.CpModel()

    # 1. Filter out maintenance rooms & strictly respect working_days if provided
    available_rooms = [r for r in request.rooms if not r.is_maintenance]
    if request.working_days:
        allowed_days = set(request.working_days)
        timeslots = [t for t in request.timeslots if t.day in allowed_days]
    else:
        timeslots = request.timeslots
    sessions = request.sessions

    if not available_rooms:
        return {"status": "error", "message": "No available rooms (all in maintenance)."}
    if not timeslots:
        return {"status": "error", "message": "No timeslots provided."}
    if not sessions:
        return {"status": "success", "schedule": []}

    # 2. Create Variables: x[(session_id, timeslot_id, room_id)]
    x = {}
    for s in sessions:
        compatible_rooms = [r for r in available_rooms if is_room_compatible(s, r)]
        if not compatible_rooms:
            return {
                "status": "failed",
                "message": (
                    f"Session {s.id} ({s.type}, Year {s.year} {s.specialty}, size {s.group_size}) "
                    "has no available room matching type and capacity."
                ),
            }
        for t in timeslots:
            for r in compatible_rooms:
                x[(s.id, t.id, r.id)] = model.NewBoolVar(f"s{s.id}_t{t.id}_r{r.id}")

    # 3. Hard Constraints
    # Constraint A: Each session must be scheduled EXACTLY once
    for s in sessions:
        vars_for_s = [
            x[(s.id, t.id, r.id)]
            for t in timeslots
            for r in available_rooms
            if (s.id, t.id, r.id) in x
        ]
        model.Add(sum(vars_for_s) == 1)

    # Constraint B: A room can only host ONE session per timeslot
    for t in timeslots:
        for r in available_rooms:
            vars_for_tr = [
                x[(s.id, t.id, r.id)]
                for s in sessions
                if (s.id, t.id, r.id) in x
            ]
            if vars_for_tr:
                model.Add(sum(vars_for_tr) <= 1)

    # Constraint C: A teacher can only teach ONE session per timeslot
    teachers = set(s.teacher_id for s in sessions)
    for t in timeslots:
        for teacher in teachers:
            vars_for_teacher = [
                x[(s.id, t.id, r.id)]
                for s in sessions
                if s.teacher_id == teacher
                for r in available_rooms
                if (s.id, t.id, r.id) in x
            ]
            if vars_for_teacher:
                model.Add(sum(vars_for_teacher) <= 1)

    # Constraint D: Group conflicts + Year/Specialty CM Blocking
    # If a CM (group_id is None) for (year, specialty) is scheduled at timeslot t,
    # NO TD/TP for any group in that (year, specialty) (and no other CM for it) can run at t.
    cohorts = set((s.year, s.specialty) for s in sessions)
    for t in timeslots:
        for (year, specialty) in cohorts:
            cohort_cms = [
                s
                for s in sessions
                if s.year == year and s.specialty == specialty and s.group_id is None
            ]
            cohort_groups = set(
                s.group_id
                for s in sessions
                if s.year == year and s.specialty == specialty and s.group_id is not None
            )

            if cohort_groups:
                for group in cohort_groups:
                    vars_for_group_and_cm = [
                        x[(s.id, t.id, r.id)]
                        for s in sessions
                        if (s.group_id == group) or (s in cohort_cms)
                        for r in available_rooms
                        if (s.id, t.id, r.id) in x
                    ]
                    if vars_for_group_and_cm:
                        model.Add(sum(vars_for_group_and_cm) <= 1)
            elif len(cohort_cms) > 1:
                vars_for_cms = [
                    x[(s.id, t.id, r.id)]
                    for s in cohort_cms
                    for r in available_rooms
                    if (s.id, t.id, r.id) in x
                ]
                if vars_for_cms:
                    model.Add(sum(vars_for_cms) <= 1)

    # 4. Soft Constraints (Optimization Objective)
    penalties = []
    prefs = request.preferences

    # Soft Constraint 1: Morning Preference (higher penalty for afternoon slots)
    if prefs.prefer_morning:
        slot_by_id_lookup = {t.id: t for t in timeslots}
        for (s_id, t_id, r_id), var in x.items():
            slot = slot_by_id_lookup[t_id]
            if not slot.is_morning:
                penalties.append(5 * var)

    days = sorted(set(t.day for t in timeslots))
    groups = [g for g in set(s.group_id for s in sessions) if g is not None]
    for group in groups:
        group_sessions = [s for s in sessions if s.group_id == group]
        for day in days:
            day_slots = [t for t in timeslots if t.day == day]
            day_vars = [
                x[(s.id, t.id, r.id)]
                for s in group_sessions
                for t in day_slots
                for r in available_rooms
                if (s.id, t.id, r.id) in x
            ]

            if not day_vars:
                continue

            # Soft Constraint 2: Workload Balance (penalty +10 per class above 2/day)
            if prefs.balance_workload:
                excess = model.NewIntVar(0, len(group_sessions), f"excess_g{group}_{day}")
                model.Add(excess >= sum(day_vars) - 2)
                penalties.append(10 * excess)

            # Soft Constraint 3: Minimize Gaps
            if prefs.minimize_gaps:
                morning_vars = [
                    x[(s.id, t.id, r.id)]
                    for s in group_sessions
                    for t in day_slots
                    if t.is_morning
                    for r in available_rooms
                    if (s.id, t.id, r.id) in x
                ]
                late_vars = [
                    x[(s.id, t.id, r.id)]
                    for s in group_sessions
                    for t in day_slots
                    if t.is_late_afternoon
                    for r in available_rooms
                    if (s.id, t.id, r.id) in x
                ]

                if morning_vars and late_vars:
                    has_morning = model.NewBoolVar(f"has_morn_g{group}_{day}")
                    has_late = model.NewBoolVar(f"has_late_g{group}_{day}")
                    gap_penalty = model.NewBoolVar(f"gap_g{group}_{day}")

                    model.AddMaxEquality(has_morning, morning_vars)
                    model.AddMaxEquality(has_late, late_vars)
                    model.Add(gap_penalty >= has_morning + has_late - 1)
                    penalties.append(5 * gap_penalty)

    if penalties:
        model.Minimize(sum(penalties))

    # 5. Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10.0
    status = solver.Solve(model)

    # 6. Format Output
    if status == cp_model.OPTIMAL or status == cp_model.FEASIBLE:
        slot_by_id = {t.id: t for t in timeslots}
        schedule = []
        for (s_id, t_id, r_id), var in x.items():
            if solver.Value(var) == 1:
                slot = slot_by_id[t_id]
                schedule.append(
                    {
                        "session_id": s_id,
                        "timeslot_id": t_id,
                        "room_id": r_id,
                        "day": slot.day,
                        "time": slot.time,
                    }
                )
        return {
            "status": "success",
            "objective_penalty": solver.ObjectiveValue(),
            "schedule": schedule,
        }
    else:
        return {
            "status": "failed",
            "message": "Could not find a valid schedule with the given constraints.",
        }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=5001)
