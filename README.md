# Unifloq

Orynez's internal company platform — people, payroll, projects and team chat in one flow.

**Status:** Phase 0 (foundation) + Phase 1 (Employee Management first slice).
Payroll, Projects and Chat are designed previews in the UI; their APIs land in later phases.
Demo data is clearly marked and must be replaced before production use.

## Architecture

```text
frontend/   Next.js (App Router, TypeScript) — premium light UI, Plus Jakarta Sans,
            reusable SVG illustration system, final uq logo in public/
backend/    Python Flask app factory — REST API, RBAC, audit log, Socket.io ready
supabase/   Idempotent SQL migrations + RLS policies (see supabase/RUN-FIRST.md)
render.yaml Render services for frontend + backend
```

Modules: 1) Employee Management, 2) Payslip & Payroll, 3) Project Management, 4) Team Chat.
Cross-module flows: payslip/task/leave notifications, joiner → #general,
deactivation cascades, attendance LOP → payroll, time logs → reports.

## Quality standards

- Industrial/MNC-standard code: typed frontend, validated APIs, standard error shape
  `{success:false,error:{code,message,details}}`, pagination `data/total/page/limit/has_next`.
- Security: Supabase Auth + RLS, RBAC on every endpoint, audit logs for sensitive writes,
  private storage buckets with signed URLs, no secrets in repo or chat.
- UI: premium light, many colours, no dark/black tiles, professional illustrations
  throughout (login, dashboard, modules, empty states), responsive + accessible.
- Schema changes ship idempotent sync SQL with a run-first note. Honest placeholders only.

## Local setup (Windows PowerShell)

```powershell
# Frontend
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev        # http://localhost:3000

# Backend (new terminal)
cd backend
Copy-Item .env.example .env
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
python run.py      # http://localhost:5000/api/v1/health
```

Without Supabase env vars the backend runs in demo in-memory mode and the
frontend shows clearly-labelled demo data.

## Verify

```powershell
cd frontend; npm run typecheck; npm run lint; npm run build
cd ..\backend; python -m pytest -q
```

## Environment variables

Frontend (`frontend/.env.local`): `NEXT_PUBLIC_API_URL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Backend (`backend/.env`): `FLASK_ENV`, `FLASK_SECRET_KEY`, `CORS_ORIGINS`,
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server-only), `PORT`.

See the `.env.example` files. Never commit real values.

## API (Phase 1)

`GET /api/v1/health` · `GET/POST /departments` · `GET/POST /employees` ·
`GET/PATCH /employees/:id` · `GET/POST /attendance` · `GET/POST /leaves` ·
`POST /leaves/:id/decision`. Demo RBAC headers: `X-Actor-Id`, `X-Actor-Role`
(replace with Supabase JWT verification before production).

## Roadmap

1. **Phase 1 (this PR):** foundation + employees, attendance, leaves, departments/org.
2. **Phase 2:** payroll engine (PF/ESI/PT/TDS/HRA/LOP) with unit tests, payslip PDF/email.
3. **Phase 3:** projects, sprints, Kanban/Gantt, time logs.
4. **Phase 4:** Socket.io team chat, notifications, presence, search.
5. **Phase 5:** cross-module integrations, Render deploy, smoke tests.

## Assets note

`frontend/public/unifloq-logo.webp` is the final approved logo (clean uq + arrow).
Binary files cannot always be pushed through the GitHub connector — if the logo or
illustration sample is missing after push, add them with a normal `git add` commit.
