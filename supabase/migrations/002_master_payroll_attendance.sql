-- Unifloq Phase 2: Master settings, Payroll/Payslips/Invoices,
-- geofence+PIN attendance, WebAuthn credentials.
-- RUN-FIRST: run AFTER 001_employee_module.sql in the Supabase SQL Editor.
-- Idempotent: safe to re-run. Seeds use ON CONFLICT DO NOTHING so admin
-- edits to master settings are never overwritten by a re-run.

create extension if not exists pgcrypto;

-- updated_at helper (shared).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ------------------------------------------------------------ master
create table if not exists public.master_settings (
  key text primary key,               -- company | payroll_rules | attendance | invoice | leave_types | roles
  value jsonb not null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.salary_components (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  type text not null check (type in ('earning','deduction')),
  taxable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.office_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_m numeric(10,2) not null default 200 check (radius_m > 0),
  require_location boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------ payroll
create table if not exists public.employee_salaries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  gross_monthly numeric(14,2) not null check (gross_monthly >= 0),
  ctc_monthly numeric(14,2) check (ctc_monthly is null or ctc_monthly >= 0),
  effective_from date not null default current_date,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, effective_from)
);
create index if not exists employee_salaries_employee_idx
  on public.employee_salaries(employee_id, effective_from desc);

create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'draft' check (status in ('draft','completed','locked')),
  employee_count int not null default 0 check (employee_count >= 0),
  total_gross numeric(16,2) not null default 0,
  total_deductions numeric(16,2) not null default 0,
  total_net numeric(16,2) not null default 0,
  total_ctc_monthly numeric(16,2) not null default 0,
  rules_snapshot jsonb,               -- payroll rules used for this run
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payroll_runs_month_idx on public.payroll_runs(month);

create table if not exists public.payslips (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.payroll_runs(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  invoice_number text not null unique,  -- from master invoice prefix/next_number
  gross_monthly numeric(14,2) not null,
  paid_gross numeric(14,2) not null,
  lop_days numeric(4,2) not null default 0 check (lop_days >= 0),
  earnings jsonb not null default '{}'::jsonb,     -- basic/hra/special_allowance
  deductions jsonb not null default '{}'::jsonb,   -- pf/esi/professional_tax/tds
  employer jsonb not null default '{}'::jsonb,     -- employer pf/esi
  total_deductions numeric(14,2) not null default 0,
  net_pay numeric(14,2) not null,
  net_in_words text,
  ctc_monthly numeric(14,2),
  calculation jsonb,                  -- full engine output snapshot
  storage_path text,                  -- private 'payslips' bucket path (signed URLs only)
  created_at timestamptz not null default now(),
  unique (run_id, employee_id)
);
create index if not exists payslips_employee_month_idx on public.payslips(employee_id, month);
create index if not exists payslips_run_idx on public.payslips(run_id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,  -- from master invoice prefix/next_number
  payslip_id uuid references public.payslips(id) on delete set null,
  customer_name text,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(16,2) not null default 0 check (subtotal >= 0),
  gst_rate numeric(5,2) not null default 18 check (gst_rate >= 0),
  cgst numeric(16,2) not null default 0,
  sgst numeric(16,2) not null default 0,
  igst numeric(16,2) not null default 0,
  gst_total numeric(16,2) not null default 0,
  total numeric(16,2) not null default 0,
  total_in_words text,
  inter_state boolean not null default false,
  currency text not null default 'INR',
  status text not null default 'issued' check (status in ('draft','issued','paid','cancelled')),
  issued_on date not null default current_date,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoices_issued_on_idx on public.invoices(issued_on);
create index if not exists invoices_payslip_idx on public.invoices(payslip_id);

-- ------------------------------------------------------------ attendance
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  office_location_id uuid references public.office_locations(id) on delete set null,
  work_date date not null default current_date,
  status text not null default 'present'
    check (status in ('present','remote','absent','half_day','on_leave')),
  clock_in timestamptz,
  clock_out timestamptz,
  worked_minutes numeric(10,2),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  distance_m numeric(12,2),
  within_geofence boolean,
  clock_out_latitude double precision,
  clock_out_longitude double precision,
  clock_out_distance_m numeric(12,2),
  same_location_verified boolean not null default false,
  method text not null default 'pin_geofence'
    check (method in ('pin','geofence','pin_geofence','webauthn','manual')),
  pin_verified boolean not null default false,
  biometric boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (clock_out is null or clock_in is null or clock_out >= clock_in)
);
create index if not exists attendance_records_employee_date_idx
  on public.attendance_records(employee_id, work_date);
-- At most one open (not clocked-out) record per employee per day.
create unique index if not exists attendance_records_one_open_idx
  on public.attendance_records(employee_id, work_date) where clock_out is null;

create table if not exists public.employee_pins (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  pin_hash text not null,             -- Werkzeug hash; never plaintext, never client-readable
  failed_attempts int not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  credential_id text not null unique, -- base64url credential id
  public_key text not null,           -- COSE public key (base64url), verify via py_webauthn
  sign_count bigint not null default 0 check (sign_count >= 0),
  transports text[] not null default '{}',
  device_name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists webauthn_credentials_employee_idx
  on public.webauthn_credentials(employee_id);

-- updated_at triggers (idempotent).
do $$
declare t text;
begin
  foreach t in array array['master_settings','salary_components','office_locations',
                           'employee_salaries','payroll_runs','invoices',
                           'attendance_records','employee_pins'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I
                    for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end $$;

-- ------------------------------------------------------------ RLS
-- Pattern consistent with 001: helpers current_employee_role()/id() from 001.
alter table public.master_settings enable row level security;
alter table public.salary_components enable row level security;
alter table public.office_locations enable row level security;
alter table public.employee_salaries enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;
alter table public.invoices enable row level security;
alter table public.attendance_records enable row level security;
alter table public.employee_pins enable row level security;
alter table public.webauthn_credentials enable row level security;

-- Master: everyone signed-in reads, admin writes.
drop policy if exists master_settings_read on public.master_settings;
create policy master_settings_read on public.master_settings for select to authenticated using (true);
drop policy if exists master_settings_write on public.master_settings;
create policy master_settings_write on public.master_settings for all to authenticated
  using (public.current_employee_role() = 'admin')
  with check (public.current_employee_role() = 'admin');

drop policy if exists salary_components_read on public.salary_components;
create policy salary_components_read on public.salary_components for select to authenticated using (true);
drop policy if exists salary_components_write on public.salary_components;
create policy salary_components_write on public.salary_components for all to authenticated
  using (public.current_employee_role() in ('admin','hr'))
  with check (public.current_employee_role() in ('admin','hr'));

drop policy if exists office_locations_read on public.office_locations;
create policy office_locations_read on public.office_locations for select to authenticated using (true);
drop policy if exists office_locations_write on public.office_locations;
create policy office_locations_write on public.office_locations for all to authenticated
  using (public.current_employee_role() = 'admin')
  with check (public.current_employee_role() = 'admin');

-- Salaries: own read; admin/hr/finance manage.
drop policy if exists employee_salaries_read on public.employee_salaries;
create policy employee_salaries_read on public.employee_salaries for select to authenticated
  using (public.current_employee_role() in ('admin','hr','finance')
         or employee_id = public.current_employee_id());
drop policy if exists employee_salaries_write on public.employee_salaries;
create policy employee_salaries_write on public.employee_salaries for all to authenticated
  using (public.current_employee_role() in ('admin','hr','finance'))
  with check (public.current_employee_role() in ('admin','hr','finance'));

-- Payroll runs/invoices: finance-facing roles only.
drop policy if exists payroll_runs_access on public.payroll_runs;
create policy payroll_runs_access on public.payroll_runs for all to authenticated
  using (public.current_employee_role() in ('admin','hr','finance'))
  with check (public.current_employee_role() in ('admin','finance'));

drop policy if exists invoices_access on public.invoices;
create policy invoices_access on public.invoices for all to authenticated
  using (public.current_employee_role() in ('admin','hr','finance'))
  with check (public.current_employee_role() in ('admin','hr','finance'));

-- Payslips: employee reads own; admin/finance write.
drop policy if exists payslips_read on public.payslips;
create policy payslips_read on public.payslips for select to authenticated
  using (public.current_employee_role() in ('admin','hr','finance')
         or employee_id = public.current_employee_id());
drop policy if exists payslips_write on public.payslips;
create policy payslips_write on public.payslips for all to authenticated
  using (public.current_employee_role() in ('admin','finance'))
  with check (public.current_employee_role() in ('admin','finance'));

-- Clock records: own + admin/hr/manager (same as 001 attendance).
drop policy if exists attendance_records_access on public.attendance_records;
create policy attendance_records_access on public.attendance_records for all to authenticated
  using (public.current_employee_role() in ('admin','hr','manager')
         or employee_id = public.current_employee_id())
  with check (public.current_employee_role() in ('admin','hr','manager')
              or employee_id = public.current_employee_id());

-- WebAuthn credentials: employee manages own (backend verifies assertions).
drop policy if exists webauthn_credentials_access on public.webauthn_credentials;
create policy webauthn_credentials_access on public.webauthn_credentials for all to authenticated
  using (employee_id = public.current_employee_id())
  with check (employee_id = public.current_employee_id());

-- employee_pins: NO client policy on purpose — only the backend service
-- role (which bypasses RLS) reads/writes PIN hashes.

-- ------------------------------------------------------------ seeds
insert into public.master_settings (key, value) values
  ('company', '{"name":"Orynez","legal_name":"Orynez","address":"Chennai, Tamil Nadu, India","email":"","phone":"","website":"orynez.com","gstin":"","pan":"","currency":"INR"}'::jsonb),
  ('payroll_rules', '{"basic_pct":50,"hra_pct_of_basic":40,"pf_rate":12,"pf_wage_cap":15000,"pf_max":1800,"esi_employee_rate":0.75,"esi_employer_rate":3.25,"esi_wage_limit":21000,"standard_days":30,"pt_slabs":[{"up_to":21000,"amount":0},{"up_to":30000,"amount":17},{"up_to":45000,"amount":39},{"up_to":60000,"amount":85},{"up_to":75000,"amount":127},{"up_to":null,"amount":183}],"tds":{"standard_deduction":75000,"cess_pct":4,"rebate_taxable_limit":700000,"rebate_max":25000}}'::jsonb),
  ('attendance', '{"office_name":"Orynez HQ, Chennai","office_lat":13.0827,"office_lng":80.2707,"radius_m":200,"require_location":true,"require_pin":true,"methods":["pin","geofence","webauthn"],"webauthn_rp_id":"localhost","webauthn_rp_name":"Unifloq"}'::jsonb),
  ('invoice', '{"prefix":"INV","next_number":1,"gst_rate":18,"inter_state":false,"currency":"INR"}'::jsonb),
  ('leave_types', '[{"name":"Casual leave","annual_days":12},{"name":"Sick leave","annual_days":12},{"name":"Earned leave","annual_days":18}]'::jsonb),
  ('roles', '["admin","hr","manager","finance","employee"]'::jsonb)
on conflict (key) do nothing;

insert into public.salary_components (code, name, type, taxable) values
  ('BASIC','Basic','earning',true),
  ('HRA','House Rent Allowance','earning',true),
  ('SPECIAL','Special Allowance','earning',true),
  ('PF','Provident Fund','deduction',false),
  ('ESI','Employee State Insurance','deduction',false),
  ('PT','Professional Tax','deduction',false),
  ('TDS','Tax Deducted at Source','deduction',false)
on conflict (code) do nothing;

insert into public.office_locations (name, latitude, longitude, radius_m, require_location)
values ('Orynez HQ, Chennai', 13.0827, 80.2707, 200, true)
on conflict (name) do nothing;
