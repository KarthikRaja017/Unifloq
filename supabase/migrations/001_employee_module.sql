-- Unifloq Phase 1: Employee Management
-- RUN-FIRST: run this whole file once in Supabase SQL Editor before using the
-- employee APIs against Supabase. It is idempotent and safe to re-run.
-- Storage buckets to create (private): employee-docs (10 MB), payslips,
-- task-attachments (10 MB), chat-attachments (25 MB). Use signed URLs only.

create extension if not exists pgcrypto;

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  head_employee_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.designations (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  level int not null default 1 check (level > 0),
  created_at timestamptz not null default now()
);
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  emp_code text not null unique,
  name text not null,
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text,
  department_id uuid references public.departments(id) on delete set null,
  designation_id uuid references public.designations(id) on delete set null,
  manager_id uuid references public.employees(id) on delete set null,
  role text not null default 'employee' check (role in ('admin','hr','manager','finance','employee')),
  status text not null default 'active' check (status in ('active','on_leave','probation','inactive')),
  location text,
  joined_on date,
  pan text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  aadhaar_last4 text check (aadhaar_last4 is null or aadhaar_last4 ~ '^[0-9]{4}$'),
  leave_balance numeric(6,2) not null default 12 check (leave_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (manager_id is null or manager_id <> id)
);
-- Add columns safely when re-running against an older partial schema.
alter table public.employees add column if not exists auth_user_id uuid;
alter table public.employees add column if not exists leave_balance numeric(6,2) not null default 12;
create unique index if not exists employees_auth_user_id_key on public.employees(auth_user_id) where auth_user_id is not null;
create index if not exists employees_department_idx on public.employees(department_id);
create index if not exists employees_manager_idx on public.employees(manager_id);
create index if not exists employees_status_idx on public.employees(status);

create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  doc_type text not null,
  storage_path text not null,
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  name text not null, relationship text, phone text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  work_date date not null,
  status text not null check (status in ('present','remote','absent','half_day','on_leave')),
  check_in timestamptz, check_out timestamptz,
  lop_days numeric(4,2) not null default 0 check (lop_days >= 0),
  created_at timestamptz not null default now(),
  unique (employee_id, work_date)
);
create table if not exists public.leave_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, annual_days numeric(6,2) not null default 12,
  created_at timestamptz not null default now()
);
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid references public.leave_types(id) on delete set null,
  start_date date not null, end_date date not null,
  days numeric(6,2) not null check (days > 0),
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (decided_by is null or decided_by <> employee_id)
);
create index if not exists leave_employee_dates_idx on public.leave_requests(employee_id, start_date, end_date);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_employee_id uuid references public.employees(id) on delete set null,
  action text not null, entity text not null, entity_id text,
  old_data jsonb, new_data jsonb, ip_address inet,
  created_at timestamptz not null default now()
);

-- Helper: current employee role from Supabase Auth user.
create or replace function public.current_employee_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.employees where auth_user_id = auth.uid() limit 1
$$;
create or replace function public.current_employee_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.employees where auth_user_id = auth.uid() limit 1
$$;

alter table public.departments enable row level security;
alter table public.designations enable row level security;
alter table public.employees enable row level security;
alter table public.employee_documents enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.attendance enable row level security;
alter table public.leave_types enable row level security;
alter table public.leave_requests enable row level security;
alter table public.audit_logs enable row level security;

-- Idempotent policies (drop + recreate).
do $$
declare t text;
begin
  foreach t in array array['departments','designations','leave_types'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.current_employee_role() in (''admin'',''hr'')) with check (public.current_employee_role() in (''admin'',''hr''))', t || '_write', t);
  end loop;
end $$;

drop policy if exists employees_read on public.employees;
create policy employees_read on public.employees for select to authenticated
  using (public.current_employee_role() in ('admin','hr','manager','finance') or id = public.current_employee_id());
drop policy if exists employees_write on public.employees;
create policy employees_write on public.employees for all to authenticated
  using (public.current_employee_role() in ('admin','hr'))
  with check (public.current_employee_role() in ('admin','hr'));

drop policy if exists attendance_access on public.attendance;
create policy attendance_access on public.attendance for all to authenticated
  using (public.current_employee_role() in ('admin','hr','manager') or employee_id = public.current_employee_id())
  with check (public.current_employee_role() in ('admin','hr','manager') or employee_id = public.current_employee_id());

drop policy if exists leave_access on public.leave_requests;
create policy leave_access on public.leave_requests for all to authenticated
  using (public.current_employee_role() in ('admin','hr','manager') or employee_id = public.current_employee_id())
  with check (public.current_employee_role() in ('admin','hr','manager') or employee_id = public.current_employee_id());

drop policy if exists documents_access on public.employee_documents;
create policy documents_access on public.employee_documents for all to authenticated
  using (public.current_employee_role() in ('admin','hr') or employee_id = public.current_employee_id())
  with check (public.current_employee_role() in ('admin','hr') or employee_id = public.current_employee_id());

drop policy if exists emergency_access on public.emergency_contacts;
create policy emergency_access on public.emergency_contacts for all to authenticated
  using (public.current_employee_role() in ('admin','hr') or employee_id = public.current_employee_id())
  with check (public.current_employee_role() in ('admin','hr') or employee_id = public.current_employee_id());

drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated
  using (public.current_employee_role() in ('admin','hr'));
-- No client insert policy for audit_logs: backend service role writes audit rows.

insert into public.departments (name) values
  ('Engineering'), ('Operations'), ('Finance'), ('Sales & HR'), ('Growth')
on conflict (name) do nothing;
insert into public.leave_types (name, annual_days) values
  ('Casual leave', 12), ('Sick leave', 12), ('Earned leave', 18)
on conflict (name) do nothing;
