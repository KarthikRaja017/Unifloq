# Unifloq

Orynez's internal company platform - people, payroll, projects and team chat in one flow.

**Status:** Phase 0 (foundation) + Phase 1 (Employee Management first slice).
Payroll, Projects and Chat are designed previews in the UI; their APIs land in later phases.
Demo data is clearly marked and must be replaced before production use.

## Architecture

```text
frontend/   Next.js (App Router, TypeScript) - premium light UI, Plus Jakarta Sans,
            reusable SVG illustration system, final uq logo in public/
backend/    Python Flask app factory - REST API, RBAC, audit log, Socket.io ready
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
Binary files cannot always be pushed through the GitHub connector - if the logo or
illustration sample is missing after push, add them with a normal `git add` commit.

## Backend Phase 2 - master, payroll, invoices, clock-in/out

Pure calc engine `backend/app/services/payroll.py` (no Flask/I/O):
Basic 50% of gross, HRA 40% of Basic, Special = remainder; PF 12% of Basic
with wage cap ₹15,000 / max ₹1,800; ESI 0.75% employee + 3.25% employer only
when gross ≤ ₹21,000; Professional Tax from configurable TN-like slabs
(monthly equivalents 0/17/39/85/127/183); TDS new-regime FY 2024-25 on
annualised gross − ₹75,000 standard deduction, 87A rebate to ₹7L, +4% cess,
÷12; LOP pro-rata over standard days (30); net, employer PF/ESI, CTC;
Indian-system amount-in-words; GST invoice totals (CGST+SGST or IGST).
Geofence/PIN: `services/geo.py` (haversine) + `services/pin.py` (Werkzeug
hashing). All rules live in mutable master settings - change them via the
API, not code.

Endpoints (existing `/api/v1` prefix, standard error/pagination shapes;
master writes admin-only, payroll/invoice writes admin/hr/finance):

- `GET/PUT /master`, `GET/PUT /master/payroll-rules`
- `POST /payroll/run` `{month, items:[{employee_id, gross?, lop_days?}]}` ·
  `GET /payroll/runs` · `GET /payroll/runs/:id`
- `GET /payslips` · `GET /payslips/:id` (full document data, invoice number
  from master prefix/counter, net in words; employees see only their own)
- `POST /invoices` (from `payslip_id`, `items`, or `amount` + GST) ·
  `GET /invoices` · `GET /invoices/:id`
- `POST /attendance/clock-in|clock-out` `{employee_id, pin, lat, lng, method}`
  - PIN hash + geofence validated; outside/missing location → 422 with
  `distance_m` when master `require_location` is on · `GET /attendance/today`
- `POST /webauthn/challenge` (stub: issues challenge) · `POST /webauthn/verify`
  (501 `not_implemented`; production design is py_webauthn against
  `webauthn_credentials`)

Demo mode is in-memory; seeded employee attendance PIN is `1234` (hashed).
Supabase: run `supabase/migrations/002_master_payroll_attendance.sql` after
001 (see `supabase/RUN-FIRST.md`). Production gaps: Supabase-backed
repository + JWT verification (demo RBAC headers today), WebAuthn
verification, PIN lockout/rate-limiting, TDS marginal relief/surcharge,
payslip PDF/email, atomic invoice-number allocation in Postgres.


## Unifloq Assistant (free, in-house) + Connected Apps
- Floating "Ask Unifloq" chatbot: own rule-based engine
  (`frontend/lib/assistant/engine.ts`, backend mirror
  `POST /api/v1/assistant/message`). **No API keys, no external LLM,
  no network calls.** Multi-turn leave application, add employee/
  department/note by chat, approve/reject leave, payroll/payslip,
  attendance, holidays, Master changes, navigation, undo.
- Role + field-level confidentiality: other people's salary/bank/PAN/
  Aadhaar/phone/leave reasons/location are refused unless own data or
  Finance/HR/SuperAdmin with permission. Secrets are never asked in chat.
- **Connected Apps** tab: NahiQ, EasyBillz, Trivon, Rivaa, ORYNEZ LEARN
  with connect/disconnect, KPI widgets, open-app deep link, per-role
  data scopes; Master → Connectors holds endpoint + masked API keys.
  Demo data is labelled until live APIs connect. Architecture/plan:
  `docs/CONNECTED-APPS-PLAN.md`.
- E2E: `e2e/assistant-journey.mjs` (30 checks).


## Web and Android app: one codebase

Unifloq web and the Android APK use the same Next.js frontend in `frontend/`.
There is no separate app UI to maintain. A change in `frontend/app`,
`frontend/components` or `frontend/lib` ships to both surfaces.

- Web: deploy `frontend/` at unifloq.orynez.com.
- Android: Capacitor wraps the same static export (`frontend/out`) through
  `frontend/capacitor.config.ts` and `frontend/android/`, package
  `com.orynez.unifloq`. Notifications live in `frontend/lib/notify.ts` and
  `frontend/components/notify-init.tsx` (chat, tasks, attendance and leave).
- Ready APK: `releases/Unifloq-v1.0.apk` in this branch bundle. Install by
  sharing the file, allowing install from unknown apps, then allowing
  Notifications and Location on first open.
- Cross-device chat and push need the backend deployed plus Firebase Cloud
  Messaging (`google-services.json` in `frontend/android/app/`, FCM key only
  in backend env). Until then data stays per phone.
