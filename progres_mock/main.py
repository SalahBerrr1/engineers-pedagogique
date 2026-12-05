from datetime import datetime, timezone
from typing import List, Optional
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="PROGRES National System Mock API",
    description="Read-only grades, enrollments, and idempotent absence ingestion for PUI-R2",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

STUDENTS = [
    {
        "student_id": "2024360101",
        "email": "student1@univ.dz",
        "full_name": "Amine Bensalem",
        "department": "Informatique",
        "specialty": "Génie Logiciel",
        "level": "L3",
        "section": "Section A",
        "group": "G1",
        "debts": [],
    },
    {
        "student_id": "2024360102",
        "email": "student2@univ.dz",
        "full_name": "Yasmine Khelifi",
        "department": "Informatique",
        "specialty": "Génie Logiciel",
        "level": "L3",
        "section": "Section A",
        "group": "G2",
        "debts": [
            {"module_code": "INF-204", "module_name": "Systèmes d'Exploitation", "debt_group": "G1-L2"}
        ],
    },
]

GRADES = [
    {
        "student_id": "2024360101",
        "semester": "S1",
        "module_code": "INF-301",
        "module_name": "Bases de Données Avancées",
        "cc": 14.5,
        "tp": 15.0,
        "emd": 13.0,
        "moyenne": 13.8,
        "credits": 6,
        "status": "VALIDÉ",
    },
    {
        "student_id": "2024360101",
        "semester": "S1",
        "module_code": "INF-302",
        "module_name": "Réseaux et Protocoles",
        "cc": 11.0,
        "tp": 12.5,
        "emd": 10.5,
        "moyenne": 11.1,
        "credits": 5,
        "status": "VALIDÉ",
    },
    {
        "student_id": "2024360102",
        "semester": "S1",
        "module_code": "INF-301",
        "module_name": "Bases de Données Avancées",
        "cc": 9.5,
        "tp": 11.0,
        "emd": 8.0,
        "moyenne": 9.1,
        "credits": 0,
        "status": "AJOURNÉ",
    },
    {
        "student_id": "2024360102",
        "semester": "S1",
        "module_code": "INF-204",
        "module_name": "Systèmes d'Exploitation (Dette)",
        "cc": 12.0,
        "tp": 13.0,
        "emd": 11.5,
        "moyenne": 12.0,
        "credits": 5,
        "status": "VALIDÉ",
    },
]

RECEIVED_ABSENCE_BATCHES: dict[str, dict] = {}


class AbsenceRecord(BaseModel):
    student_id: str
    module_code: str
    unjustified_count: int = Field(ge=0)
    excluded: bool = False


class FinalizedAbsencesPayload(BaseModel):
    batch_id: str = Field(..., description="Unique idempotency key per export")
    semester: str = "S1"
    department: str
    records: List[AbsenceRecord]


@app.get("/health")
def health():
    return {"status": "ok", "service": "progres-mock"}


@app.get("/api/progres/notes/{student_id}")
def get_student_notes(student_id: str, semester: Optional[str] = Query(None)):
    student = next((s for s in STUDENTS if s["student_id"] == student_id), None)
    if not student:
        raise HTTPException(status_code=404, detail="Étudiant introuvable dans PROGRES")

    notes = [
        g for g in GRADES
        if g["student_id"] == student_id and (not semester or g["semester"] == semester)
    ]
    return {
        "source": "PROGRES_NATIONAL_READ_ONLY",
        "student": {
            "student_id": student["student_id"],
            "full_name": student["full_name"],
            "specialty": student["specialty"],
            "level": student["level"],
            "group": student["group"],
        },
        "notes": notes,
    }


@app.get("/api/progres/groupes-etudiants")
def get_groups_and_students(department: Optional[str] = Query(None)):
    data = [s for s in STUDENTS if not department or s["department"].lower() == department.lower()]
    return {"count": len(data), "students": data}


@app.post("/api/progres/absences")
def post_finalized_absences(payload: FinalizedAbsencesPayload):
    if payload.batch_id in RECEIVED_ABSENCE_BATCHES:
        return {
            "status": "ALREADY_PROCESSED",
            "idempotent": True,
            "batch_id": payload.batch_id,
            "received_at": RECEIVED_ABSENCE_BATCHES[payload.batch_id]["received_at"],
        }

    entry = {
        "batch_id": payload.batch_id,
        "semester": payload.semester,
        "department": payload.department,
        "records_count": len(payload.records),
        "received_at": datetime.now(timezone.utc).isoformat(),
    }
    RECEIVED_ABSENCE_BATCHES[payload.batch_id] = entry
    return {"status": "ACCEPTED", "idempotent": False, **entry}
