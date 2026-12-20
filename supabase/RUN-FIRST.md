# Supabase — RUN FIRST

1. Create/open the Unifloq Supabase project.
2. Open **SQL Editor**, paste `migrations/001_employee_module.sql`, and run it once.
   It is idempotent (safe to re-run) and enables RLS on every employee-module table.
3. In **Storage**, create private buckets: `employee-docs`, `payslips`,
   `task-attachments`, `chat-attachments`. Never make employee/payslip buckets public;
   serve files through signed, expiring URLs from the backend.
4. Copy the project URL + anon key to the frontend env and the service-role key
   **only** to the backend env. Never commit real keys or paste them in chat.
5. Create the first admin in Supabase Auth, insert their `employees` row with
   `role='admin'` and matching `auth_user_id`, then sign in.
6. **Phase 2 (master/payroll/attendance):** after 001, paste
   `migrations/002_master_payroll_attendance.sql` in the SQL Editor and run it.
   It is idempotent and seeds master settings (company, payroll rules,
   attendance office/geofence, invoice prefix, leave types, roles), salary
   components and the Chennai office location — re-running never overwrites
   admin edits. It adds `master_settings`, `salary_components`,
   `employee_salaries`, `payroll_runs`, `payslips`, `invoices`,
   `office_locations`, `attendance_records`, `employee_pins` (no client RLS
   policy: backend service role only) and `webauthn_credentials`, all with
   RLS enabled.
7. **Phase 3 (RBAC):** after 001 + 002, paste `migrations/003_rbac.sql` in
   the SQL Editor and run it. It is idempotent and adds `roles`,
   `permissions` (9 pages × 6 actions), `role_permissions` (full matrix
   per role) and `employee_roles`, all with RLS enabled. It seeds the
   preset roles (`super_admin`, `hr`, `finance`, `manager`, `employee`)
   with their matrices — re-running never overwrites admin edits — and
   backfills `employee_roles` from the legacy `employees.role` column
   (`admin` → `super_admin`), so the first admin from step 5 becomes
   super admin automatically. Verify at least one employee has the
   `super_admin` role before relying on RBAC; the super admin role
   cannot be edited/deleted and preset roles cannot be deleted
   (enforced by a DB trigger as well as the backend). Custom roles are
   created/cloned/assigned from Master settings (`master/edit`).
8. Before production: set the real office latitude/longitude/radius and
   company GSTIN/PAN in master settings, set each employee's attendance PIN
   (demo seed PIN is `1234`, stored hashed — never ship it), and set the
   WebAuthn relying-party id to the real domain. WebAuthn verification is a
   documented stub until py_webauthn is wired in the backend.
9. **Profile images (avatars):** in Storage, create a private `avatars`
   bucket (PNG/JPEG/WebP only, 5 MB limit). Add `avatar_path text` to
   `employees`. Upload flow: client crops to a 512×512 JPEG, backend
   (service role) writes it to `avatars/<employee_id>/avatar.jpg` and
   stores that path; the UI receives a signed, expiring URL as
   `avatarUrl`. RLS/storage policy: a member may write only their own
   `avatars/<their employee_id>/…` prefix; HR/admin (`employees/edit`)
   may write any member's; reads for signed-in members only. Removing a
   photo deletes the object and clears `avatar_path` (UI falls back to
   coloured initials). Until this is wired, the frontend stores the
   cropped image as a data URL in the local master store
   (`profileImages`, browser-only) — no demo images ship.
