# PUI - R2 Pédagogie Module (Hackathon MVP)

## 📖 Project Overview
This repository contains the complete prototype for the **R2 Pédagogie** module of the Portail Universitaire Interactif (PUI). Built for the 48-hour BitHack 2.0 Hackathon, this MVP completely digitizes the university's pedagogical lifecycle, replacing paper attendance, manual timetabling, and scattered course materials with a dynamic, AI-powered, role-based web application.

**Strict Rule Enforced:** Grades are strictly read-only. There are no database tables, API endpoints, or UI inputs to create, edit, or delete grades (Complies with PROGRES national system rules).

---

## 🚀 Tech Stack & Architecture
*   **Frontend & Core Backend:** Next.js 16 (App Router), React, Tailwind CSS, JavaScript.
*   **Database:** PostgreSQL.
*   **ORM:** Prisma.
*   **AI Optimization Engine:** Python 3 + FastAPI + Google OR-Tools (CP-SAT).
*   **Infrastructure:** Docker & Docker Compose.

---

## ✨ Key Features

### M1 — Emploi du temps (Timetable)
*   **Manual Scheduling:** Conflict detection for Teachers, Rooms, and Groups.
*   **AI Auto-Generation:** Integrates a Python microservice running Google OR-Tools. It mathematically guarantees zero conflicts and respects Room Capacities (Amphi vs. Small), Room Maintenance, and Teacher Assignments.
*   **Visual & Grid Views:** Includes a printable Calendar Grid and a detailed Table view. Exports to PDF via native print.
*   **Strict Publishing:** The N1 cannot publish a timetable unless the week's capacity is fully respected and all sessions are assigned.

### M2 — Présences (Attendance & Justifications)
*   **Dynamic QR Code:** Teachers generate a QR code that expires every **20 seconds** to prevent screenshot fraud. 
*   **Live Sync:** The teacher's dashboard polls the database every 3 seconds to show students scanning in real-time.
*   **Justifications:** Students have a strict 3-working-day window (excluding weekends) to upload PDF/JPG proof. 
*   **Alerts & Exclusion:** If a student hits 5 absences, an email warning is triggered. At 6, an automatic exclusion request is sent to the Rectorate (N3).
*   **Teacher Absence (Rattrapage):** Teachers can declare an absence, freeing up the room and group for a makeup session.

### M3 — Ressources pédagogiques
*   **Upload & Versioning:** Teachers can upload resources (v1.0, v2.0) with strict size/type validation.
*   **Strict RBAC:** Students can only download resources for their specific group. A direct link from a student in another group returns `403 Forbidden`.
*   **Management:** Teachers can toggle resources between Public/Private and delete them.

---

## 🛠️ Quick Start (One-Command Setup)

### Prerequisites
*   [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/) installed.

### Installation
1. Clone the repository:
   ```bash
   git clone <your-repo-url>
   cd engineers-pedagogique
Build and start the entire ecosystem (Database, Next.js, Python Solver):

bash
docker-compose up --build -d
Access the application:

Web App: http://localhost:3000

API Docs (Swagger): http://localhost:5001/docs

🔐 Demo Accounts
Use these credentials to test the RBAC and workflows during the presentation.

Role	Profile	Email	Password
N1	Dept. Head	n1@pui.edu	password123
A2	Teacher	teacher@pui.edu	password123
A1	Student 1 (Group A)	student.a@pui.edu	password123
A1	Student 2 (Group B)	student.b@pui.edu	password123
🎭 The 7-Minute Demo Scenario
N1 (Timetable): Log in as N1. Show the AI Generation modal. Click "Generate Entire Week". Show how OR-Tools assigns the CM to the Amphi and TDs to Small rooms.

Publish: Click Publish Timetable. Show the PDF export.

Teacher (QR Code): Log in as Teacher. Click "Take Attendance". Show the 20-second countdown on the QR code.

Student (Scan): Scan the QR (or open the link in Incognito). Switch back to the Teacher screen to show the student appearing live.

Student (Justification): In Incognito, go to the Student Dashboard. Show the absence list and upload a dummy PDF.

N1 (Validation): Go to N1 -> Justifications. Reject the file with a reason. Show the Email Outbox tab to prove the student was notified.

M3 (Resources): Show the Teacher uploading a v2.0 file. Show the Student downloading it. Show N1's read-only oversight.