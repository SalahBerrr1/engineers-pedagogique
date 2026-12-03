# engineers-pedagogique
A BitHack 2.0 hackathon theme (theme 1)

# PUI - R2 Pédagogie Module (Hackathon MVP)

## Project Overview
This repository contains the prototype for the R2 Pédagogie module of the Portail Universitaire Interactif (PUI). Built during a 48-hour hackathon, this MVP replaces paper-based attendance and static timetables with a dynamic, role-based web application.

**Core Features:**
*   **M1 — Emploi du temps:** Creation of class sessions with automatic conflict detection (teacher, room, group) and room maintenance checks.
*   **M2 — Présences:** Web and time-limited QR Code attendance, absence justification workflow, and automatic absenteeism threshold alerts.
*   **M3 — Ressources pédagogiques:** Secure, role-based file uploading and downloading with version control.

**Strict Rule:** Grades are read-only. There is no input field or API endpoint to create, edit, or delete grades. (Complies with PROGRES national system rules).

---

## User Roles & Access (RBAC)
The application strictly enforces role-based access control on the backend (server-side).

*   **A1 (Student):** Views own group's timetable, views/downloads authorized module resources, uploads absence justifications, and views personal absenteeism rate.
*   **A2 (Teacher):** Views own schedule, takes attendance (Web or QR), uploads resources, and proposes catch-up sessions.
*   **A3 (ATS Staff):** Views global timetables for logistics support.
*   **N1 (Department Head):** Creates/publishes timetables, validates absence justifications, proposes student exclusions.
*   **N2 (Dean):** Supervises faculty, confirms/rejects exclusions (Workflow W3).
*   **N3 (Rectorate):** Global read-only consultation and indicators.

---

## Tech Stack
*   **Frontend:** Next.js (React) + Tailwind CSS + JavaScript
*   **Backend:** Node.js + Express.js
*   **Database:** PostgreSQL
*   **ORM:** Prisma
*   **Authentication:** JWT (JSON Web Tokens)
*   **Infrastructure:** Docker & Docker Compose

---

## Quick Start (One-Command Setup)

### Prerequisites
*   [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/) installed on your machine.

### Installation
1. Clone this repository:
   ```bash
   git clone <your-repo-url>
   cd <your-repo-name>
Start the entire application (Database, Backend, Frontend) with one command:

bash
docker-compose up --build
Access the application:

Frontend (Web App): http://localhost:3000

Backend API: http://localhost:5000

API Documentation (Swagger): http://localhost:5000/api-docs

Manual Setup (Without Docker)
If you prefer to run the services manually:

Create a PostgreSQL database and update the .env file with your credentials.

Run npm install in both the /backend and /frontend folders.

In /backend, run npx prisma migrate dev to set up the database tables.

In /backend, run npm run dev.

In /frontend, run npm run dev.

Demo Accounts
Use the following credentials to test the application during the live demo.

Role	Profile	Email	Password
A1	Student (Group A)	student.a@univ.dz	password123
A1	Student (Group B)	student.b@univ.dz	password123
A2	Teacher	teacher@univ.dz	password123
N1	Dept. Head	dept.head@univ.dz	password123
N2	Dean	dean@univ.dz	password123
N3	Rectorate	rectorat@univ.dz	password123
The 7-Minute Demo Scenario
This project was designed to perfectly execute the jury's imposed scenario:

Conflict: N1 tries to create a session that conflicts with a room in maintenance (Rejected).

Publish: N1 corrects the time and publishes the timetable.

QR Call: Teacher generates a time-limited QR code; a student scans it to mark themselves present.

Justification: An absent student uploads a PDF justification; N1 validates it.

Threshold: A second student crosses the absenteeism threshold, triggering an automatic alert.

Security: A student from Group B tries to access a resource for Group A (Denied with 403 Forbidden).

Mock APIs
To ensure the application remains functional without external university systems, the following mocks are included:

R13 Mock (Rooms): Returns room availability and maintenance status (/mocks/r13.js).

PROGRES Mock (Grades/Students): Returns enrolled students and receives finalized absences (/mocks/progres.js).

Resilience: If the mocks are offline, the backend gracefully degrades, logs a warning, and allows the system to operate in a limited mode.

API Documentation
The backend is fully documented using OpenAPI (Swagger).
To view and test the API endpoints (including RBAC and conflict rules), navigate to:
http://localhost:5000/api-docs

Project Structure
text
/
├── frontend/             # Next.js Web App (Responsive for 360px+)
├── backend/              # Node.js Express API
│   ├── src/              # Source code
│   │   ├── controllers/  # HTTP request handling
│   │   ├── services/     # Business logic (conflict checking, etc.)
│   │   ├── routes/       # Express routes
│   │   └── middlewares/  # JWT authentication & RBAC guards
│   └── prisma/           # Database schema and seeds
├── mocks/                # Fake external APIs (R13, PROGRES)
└── docker-compose.yml