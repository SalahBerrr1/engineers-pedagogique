from fastapi import FastAPI
from pydantic import BaseModel
from typing import List
from ortools.sat.python import cp_model
import uvicorn

app = FastAPI(title="PUI Timetable Solver")

# --- Data Models (What the Next.js backend will send us) ---
class SessionInput(BaseModel):
    id: int
    teacher_id: int
    group_id: int

class RoomInput(BaseModel):
    id: int
    is_maintenance: bool

class SolverRequest(BaseModel):
    sessions: List[SessionInput]
    rooms: List[RoomInput]
    timeslots: List[int] # e.g., [1, 2, 3, 4, 5, 6, 7, 8] representing different time blocks

# --- The Solver Endpoint ---
@app.post("/solve")
def solve_timetable(request: SolverRequest):
    model = cp_model.CpModel()

    # 1. Filter out maintenance rooms
    available_rooms = [r.id for r in request.rooms if not r.is_maintenance]
    timeslots = request.timeslots
    sessions = request.sessions

    if not available_rooms:
        return {"status": "error", "message": "No available rooms (all in maintenance)."}

    # 2. Create Variables: x[(session_id, timeslot, room_id)]
    # 1 = this session is scheduled at this time in this room, 0 = otherwise
    x = {}
    for s in sessions:
        for t in timeslots:
            for r in available_rooms:
                x[(s.id, t, r)] = model.NewBoolVar(f"s{s.id}_t{t}_r{r}")

    # 3. Add Constraints
    # Constraint A: Each session must be scheduled EXACTLY once
    for s in sessions:
        model.Add(sum(x[(s.id, t, r)] for t in timeslots for r in available_rooms) == 1)

    # Constraint B: A room can only host ONE session per timeslot
    for t in timeslots:
        for r in available_rooms:
            model.Add(sum(x[(s.id, t, r)] for s in sessions) <= 1)

    # Constraint C: A teacher can only teach ONE session per timeslot
    for t in timeslots:
        teachers = set([s.teacher_id for s in sessions])
        for teacher in teachers:
            teacher_sessions = [s.id for s in sessions if s.teacher_id == teacher]
            model.Add(sum(x[(s_id, t, r)] for s_id in teacher_sessions for r in available_rooms) <= 1)

    # Constraint D: A group can only have ONE session per timeslot
    for t in timeslots:
        groups = set([s.group_id for s in sessions])
        for group in groups:
            group_sessions = [s.id for s in sessions if s.group_id == group]
            model.Add(sum(x[(s_id, t, r)] for s_id in group_sessions for r in available_rooms) <= 1)

    # 4. Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10.0 # Don't let it run forever
    status = solver.Solve(model)

    # 5. Format Output
    if status == cp_model.OPTIMAL or status == cp_model.FEASIBLE:
        schedule = []
        for s in sessions:
            for t in timeslots:
                for r in available_rooms:
                    if solver.Value(x[(s.id, t, r)]) == 1:
                        schedule.append({
                            "session_id": s.id,
                            "timeslot_id": t,
                            "room_id": r
                        })
        return {"status": "success", "schedule": schedule}
    else:
        return {"status": "failed", "message": "Could not find a valid schedule with the given constraints."}

# To run directly via `python main.py`
if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=5001)