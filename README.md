# Joineazy — Student, Group & Assignment Management System

Role-based full-stack web application built for **Joineazy Technical Task Assignment (Task 1)**. Students form groups, add members, access external OneDrive submission links, confirm submissions via a two-step verification modal, and track progress visually. Professors (Admins) create/edit assignments, target all students or specific groups, monitor group-wise & student-wise confirmations, and view completion analytics.

---

## 1. Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS, React Router, Axios, Lucide Icons
- **Backend:** Node.js 22, Express.js, `pg` (PostgreSQL pool), `bcryptjs`, `jsonwebtoken`, CORS, dotenv
- **Database:** PostgreSQL (Neon cloud PostgreSQL for live deployment; `postgres:16-alpine` for Docker)
- **Containerization:** Docker & Docker Compose (multi-stage Nginx build for frontend)
- **Deployment:** Vercel / Netlify (frontend) + Render (backend) + Neon (database)

---

## 2. Project Structure

```text
├── backend/
│   ├── src/
│   │   ├── config/db.js                  # PostgreSQL Pool + SSL toggle
│   │   ├── db/
│   │   │   ├── schema.sql                # Normalized SQL schema & indexes
│   │   │   ├── initDb.js                 # Schema initializer script
│   │   │   └── seed.js                   # Idempotent demo admin + sample assignments
│   │   ├── middleware/auth.js            # JWT authenticate + role authorize guards
│   │   ├── controllers/                  # auth, group, assignment, submission, admin
│   │   ├── routes/                       # Express routers per domain
│   │   └── server.js                     # App entry point, CORS, health check
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── public/_redirects                 # Netlify SPA routing fallback
│   ├── src/
│   │   ├── api/client.js                 # Axios instance with JWT interceptor
│   │   ├── context/AuthContext.jsx       # Auth state + /api/auth/me restore
│   │   ├── components/
│   │   │   ├── ProtectedRoute.jsx        # Role-based route guard
│   │   │   ├── ProgressBar.jsx           # Animated bar + completion badge
│   │   │   └── ConfirmSubmissionModal.jsx # Two-step confirmation modal
│   │   └── pages/
│   │       ├── LoginPage.jsx
│   │       ├── RegisterPage.jsx
│   │       ├── StudentDashboard.jsx
│   │       └── AdminDashboard.jsx
│   ├── Dockerfile                        # Multi-stage Node build -> Nginx serve
│   ├── nginx.conf                        # SPA try_files fallback
│   ├── vercel.json                       # Vercel SPA rewrite rule
│   └── .env.example
├── docker-compose.yml                    # Runs postgres + backend + frontend together
└── README.md
```

---

## 3. Architecture Overview

```mermaid
flowchart LR
    U[Browser / React + Tailwind] -->|Axios + Bearer JWT| API[Express REST API]
    API -->|authMiddleware + roleMiddleware| C[Controllers]
    C -->|Parameterized SQL via pg.Pool| DB[(PostgreSQL)]
    U -->|External Upload| OD[OneDrive Link]
```

**Request flow:**
1. User registers or logs in via `/api/auth/register` or `/api/auth/login`.
2. Backend hashes/verifies passwords using `bcryptjs` and signs a JWT payload `{ userId, role, email }`.
3. React stores the token in `localStorage`, and an Axios request interceptor attaches `Authorization: Bearer <token>` on every request.
4. Express verifies the signature (`401` if invalid/missing) and checks the user's role (`403` if unauthorized).
5. Controllers execute parameterized SQL queries (and `BEGIN`/`COMMIT`/`ROLLBACK` transactions for multi-table writes) against PostgreSQL.

---

## 4. Database Schema & ER Diagram

```mermaid
erDiagram
    USERS ||--o{ GROUPS : creates
    USERS ||--o{ GROUP_MEMBERS : joins
    GROUPS ||--o{ GROUP_MEMBERS : contains
    USERS ||--o{ ASSIGNMENTS : posts
    ASSIGNMENTS ||--o{ ASSIGNMENT_TARGETS : targets
    GROUPS ||--o{ ASSIGNMENT_TARGETS : receives
    ASSIGNMENTS ||--o{ SUBMISSIONS : tracks
    GROUPS ||--o{ SUBMISSIONS : submits
    USERS ||--o{ SUBMISSIONS : confirms

    USERS {
        int id PK
        string name
        string email UK
        string student_id UK "nullable for ADMIN"
        string password_hash
        string role "STUDENT | ADMIN"
        timestamp created_at
    }
    GROUPS {
        int id PK
        string name
        text description
        int created_by FK
        timestamp created_at
    }
    GROUP_MEMBERS {
        int id PK
        int group_id FK
        int user_id FK
        string role_in_group "LEADER | MEMBER"
        timestamp joined_at
    }
    ASSIGNMENTS {
        int id PK
        string title
        text description
        timestamp due_date
        text onedrive_link
        string assign_to "ALL | SPECIFIC"
        int created_by FK
        timestamp created_at
        timestamp updated_at
    }
    ASSIGNMENT_TARGETS {
        int id PK
        int assignment_id FK
        int group_id FK
    }
    SUBMISSIONS {
        int id PK
        int assignment_id FK
        int group_id FK
        int confirmed_by FK
        string status "SUBMITTED"
        text note
        timestamp confirmed_at
    }
```

### Notable Constraints
- **Partial unique index** on `users(student_id) WHERE student_id IS NOT NULL` lets multiple Admins have `NULL` student IDs while keeping every student ID unique.
- `UNIQUE(group_id, user_id)` prevents adding the same student to a group twice.
- `UNIQUE(assignment_id, group_id)` guarantees one submission confirmation per group per assignment.
- `ON DELETE CASCADE` prevents orphan records when groups or assignments are removed.

---

## 5. API Endpoints

### Public / Auth
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Express + PostgreSQL connectivity check |
| `POST` | `/api/auth/register` | Public | Register a new `STUDENT` account (bcrypt hash + JWT) |
| `POST` | `/api/auth/login` | Public | Login for `STUDENT` or `ADMIN`, returns JWT |
| `GET` | `/api/auth/me` | JWT | Returns current logged-in user profile |

### Student Role
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/groups` | STUDENT | Create group & auto-add creator as `LEADER` (transaction) |
| `GET` | `/api/groups/my` | STUDENT | Get student's groups with members & progress % |
| `POST` | `/api/groups/:groupId/members` | STUDENT | Add registered student by email or `student_id` |
| `DELETE` | `/api/groups/:groupId/members/:memberId` | STUDENT | Leader removes member or member leaves |
| `GET` | `/api/assignments?groupId=` | JWT | List visible assignments with submission status & summary |
| `GET` | `/api/assignments/:id` | JWT | Get single assignment detail |
| `POST` | `/api/submissions/confirm` | STUDENT | Two-step confirmation (`confirmed: true` required) |
| `GET` | `/api/submissions/group/:groupId` | JWT | List group submissions |

### Admin (Professor) Role
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/groups` | ADMIN | All groups, members, and progress % |
| `GET` | `/api/admin/assignments` | ADMIN | All assignments with target groups & completion % |
| `POST` | `/api/admin/assignments` | ADMIN | Create assignment (`ALL` or `SPECIFIC` groups) |
| `PUT` | `/api/admin/assignments/:id` | ADMIN | Edit assignment & replace target groups atomically |
| `DELETE` | `/api/admin/assignments/:id` | ADMIN | Delete assignment (cascades targets & submissions) |
| `GET` | `/api/admin/analytics` | ADMIN | Summary KPIs, group performance & assignment completion |
| `GET` | `/api/admin/tracking?assignmentId=` | ADMIN | Group-wise & student-wise confirmation tables |

---

## 6. Demo Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| **Professor (Admin)** | `professor@joineazy.edu` | `Password123!` |
| **Student** | Register any account at `/register` | *(chosen at signup)* |

---

## 7. Setup & Run Instructions

### Option A: Run Locally (with Cloud PostgreSQL)
1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env   # Fill DATABASE_URL and JWT_SECRET
   npm install
   npm run db:init
   npm run db:seed
   npm run dev
   ```
   Runs on `http://localhost:5000`.

2. **Frontend:**
   ```bash
   cd frontend
   cp .env.example .env   # VITE_API_URL=http://localhost:5000/api
   npm install
   npm run dev
   ```
   Runs on `http://localhost:5173`.

### Option B: Run Everything with Docker Compose
```bash
docker compose up --build
```
- Frontend (Nginx): `http://localhost:3000`
- Backend API: `http://localhost:5000/api`
- PostgreSQL: `localhost:5432`

Docker waits for the Postgres healthcheck (`pg_isready`), automatically initializes the schema, seeds the demo professor + 2 sample assignments, and serves the production React bundle via Nginx.

---

## 8. Key Design & Deployment Decisions

- **Strict Role Separation:** Public registration always forces `role = 'STUDENT'` so clients cannot self-escalate to `ADMIN`. Authorization is enforced on the backend middleware (`401` vs `403`), not just in React routing.
- **ACID Transactions:** Group creation (`groups` + `group_members`) and assignment target updates (`assignments` + `assignment_targets`) use `BEGIN`/`COMMIT`/`ROLLBACK` to prevent partial writes.
- **Two-Step Confirmation Integrity:** Both the UI modal and `POST /api/submissions/confirm` enforce explicit confirmation (`confirmed === true`) before persisting.
- **SPA Routing on Vercel/Netlify/Docker:** Added `vercel.json`, `public/_redirects`, and `nginx.conf` so refreshing nested routes like `/student` or `/admin` never produces a 404.
- **Docker Layer Caching & Multi-Stage Build:** Copying `package*.json` before source code caches `npm ci`, and the frontend uses a two-stage build (`node:22-alpine` → `nginx:1.27-alpine`) for a small production image.
- **CORS Trailing-Slash Normalization:** The Express CORS handler trims trailing slashes and supports comma-separated origins to prevent common deployment mismatches.
