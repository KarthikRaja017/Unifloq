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
