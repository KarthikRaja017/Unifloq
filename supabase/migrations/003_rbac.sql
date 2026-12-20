-- Unifloq Phase 3: RBAC roles + page/action permission matrix.
-- RUN-FIRST: run AFTER 001_employee_module.sql and
-- 002_master_payroll_attendance.sql in the Supabase SQL Editor.
-- Idempotent: safe to re-run. Seeds use ON CONFLICT DO NOTHING so admin
-- edits to preset roles/matrices are never overwritten by a re-run
-- (changing a preset default later needs an explicit UPDATE migration).
--
-- Model mirrors backend/app/rbac.py: pages x actions matrix per role,
-- employees get roles via employee_roles, super_admin bypasses checks.
-- role_permissions stores the FULL matrix (one row per role/page/action
-- with granted true/false), same shape the API returns.
--
-- Production auth note: the backend verifies the Supabase JWT, maps
-- auth.uid() -> employees.auth_user_id, then reads employee_roles.
-- Do NOT trust roles/permissions from user_metadata (user-editable).
-- If JWT claims are wanted for performance, mint them server-side into
-- app_metadata via a custom access-token hook and treat the database
-- as the source of truth on any mismatch.

create extension if not exists pgcrypto;

-- updated_at helper (also defined in 002; repeated so 003 stands alone).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ------------------------------------------------------------ tables
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,          -- super_admin | hr | finance | manager | employee | custom
  name text not null,
  description text not null default '',
  colour text not null default '#64748B'
    check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  is_preset boolean not null default false,
  is_protected boolean not null default false,  -- super_admin: no edit/delete
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_protected or slug = 'super_admin')
);
create unique index if not exists roles_name_lower_key
  on public.roles (lower(name));

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  page text not null check (page in
    ('dashboard','employees','attendance','leaves','departments',
     'payroll','projects','chat','master')),
  action text not null check (action in
    ('view','create','edit','delete','approve','export')),
  created_at timestamptz not null default now(),
  unique (page, action)
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  granted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);
create index if not exists role_permissions_permission_idx
  on public.role_permissions(permission_id);

create table if not exists public.employee_roles (
  employee_id uuid not null references public.employees(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (employee_id, role_id)
);
create index if not exists employee_roles_role_idx
  on public.employee_roles(role_id);

drop trigger if exists roles_set_updated_at on public.roles;
create trigger roles_set_updated_at before update on public.roles
  for each row execute function public.set_updated_at();
drop trigger if exists role_permissions_set_updated_at on public.role_permissions;
create trigger role_permissions_set_updated_at before update on public.role_permissions
  for each row execute function public.set_updated_at();

-- Preset protection at the DB layer (backend enforces the same rules):
-- super_admin rows cannot be updated/deleted, presets cannot be deleted,
-- and slug/is_preset/is_protected are immutable after insert. Emergency
-- maintenance: disable this trigger inside the migration transaction.
create or replace function public.protect_preset_roles()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_preset then
      raise exception 'Preset role % cannot be deleted; clone it to customize', old.slug;
    end if;
    return old;
  end if;
  if old.is_protected then
    raise exception 'Super Admin role cannot be edited';
  end if;
  if new.slug <> old.slug or new.is_preset <> old.is_preset
     or new.is_protected <> old.is_protected then
    raise exception 'slug/is_preset/is_protected are immutable';
  end if;
  return new;
end $$;
drop trigger if exists roles_protect_presets on public.roles;
create trigger roles_protect_presets before update or delete on public.roles
  for each row execute function public.protect_preset_roles();

-- ------------------------------------------------------------ helpers
-- Permission check for the signed-in user (auth.uid() -> employee ->
-- assigned roles -> matrix). SECURITY DEFINER so RLS policies can use
-- it without recursive policy evaluation on employee_roles.
create or replace function public.current_employee_has_permission(p_page text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.employees e
    join public.employee_roles er on er.employee_id = e.id
    join public.roles r on r.id = er.role_id
    left join public.permissions p
      on p.page = p_page and p.action = p_action
    left join public.role_permissions rp
      on rp.role_id = r.id and rp.permission_id = p.id
    where e.auth_user_id = auth.uid()
      and (r.slug = 'super_admin' or coalesce(rp.granted, false))
  )
$$;

create or replace function public.current_employee_is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.employees e
    join public.employee_roles er on er.employee_id = e.id
    join public.roles r on r.id = er.role_id
    where e.auth_user_id = auth.uid() and r.slug = 'super_admin'
  )
$$;

-- ------------------------------------------------------------ RLS
-- Service role bypasses RLS (full access for the backend); explicit
-- service_role policies below document that intent. Authenticated
-- clients can read their own roles/permissions and, with master/view
-- or master/edit, administer RBAC. All other writes stay backend-only.
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.employee_roles enable row level security;

-- Permission catalog: readable by any signed-in user, writable by none
-- (seeded here; new pages/actions arrive via migration).
drop policy if exists permissions_read on public.permissions;
create policy permissions_read on public.permissions
  for select to authenticated using (true);

-- Roles: own assigned roles or master/view to read; master/edit to
-- create custom roles and edit non-protected roles; delete custom only.
drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles for select to authenticated
  using (public.current_employee_has_permission('master', 'view')
         or exists (select 1 from public.employee_roles er
                    where er.role_id = roles.id
                      and er.employee_id = public.current_employee_id()));
drop policy if exists roles_insert on public.roles;
create policy roles_insert on public.roles for insert to authenticated
  with check (public.current_employee_has_permission('master', 'edit')
              and not is_preset and not is_protected);
drop policy if exists roles_update on public.roles;
create policy roles_update on public.roles for update to authenticated
  using (public.current_employee_has_permission('master', 'edit')
         and not is_protected)
  with check (public.current_employee_has_permission('master', 'edit')
              and not is_protected);
drop policy if exists roles_delete on public.roles;
create policy roles_delete on public.roles for delete to authenticated
  using (public.current_employee_has_permission('master', 'edit')
         and not is_preset);

-- Matrix rows: same read rule as roles; master/edit writes, never for
-- the protected super_admin role (its matrix is all-granted by bypass).
drop policy if exists role_permissions_read on public.role_permissions;
create policy role_permissions_read on public.role_permissions
  for select to authenticated
  using (public.current_employee_has_permission('master', 'view')
         or exists (select 1 from public.employee_roles er
                    where er.role_id = role_permissions.role_id
                      and er.employee_id = public.current_employee_id()));
drop policy if exists role_permissions_write on public.role_permissions;
create policy role_permissions_write on public.role_permissions
  for all to authenticated
  using (public.current_employee_has_permission('master', 'edit')
         and not exists (select 1 from public.roles r
                         where r.id = role_permissions.role_id
                           and r.is_protected))
  with check (public.current_employee_has_permission('master', 'edit')
              and not exists (select 1 from public.roles r
                              where r.id = role_permissions.role_id
                                and r.is_protected));

-- Assignments: read own or with master/view; master/edit assigns.
-- (Backend additionally refuses removing the last super_admin.)
drop policy if exists employee_roles_read on public.employee_roles;
create policy employee_roles_read on public.employee_roles
  for select to authenticated
  using (employee_id = public.current_employee_id()
         or public.current_employee_has_permission('master', 'view'));
drop policy if exists employee_roles_write on public.employee_roles;
create policy employee_roles_write on public.employee_roles
  for all to authenticated
  using (public.current_employee_has_permission('master', 'edit'))
  with check (public.current_employee_has_permission('master', 'edit'));

-- Explicit service-role full access (backend). Note: service_role
-- already bypasses RLS unless FORCE ROW LEVEL SECURITY is set.
do $$
declare t text;
begin
  foreach t in array array['roles','permissions','role_permissions','employee_roles'] loop
    execute format('drop policy if exists %I on public.%I', t || '_service_role', t);
    execute format('create policy %I on public.%I for all to service_role
                    using (true) with check (true)', t || '_service_role', t);
  end loop;
end $$;

-- ------------------------------------------------------------ seeds
-- Permission catalog: 9 pages x 6 actions.
insert into public.permissions (page, action)
select page, action
from unnest(array['dashboard','employees','attendance','leaves',
                  'departments','payroll','projects','chat','master']) as page
cross join unnest(array['view','create','edit','delete','approve','export']) as action
on conflict (page, action) do nothing;

-- Preset roles (matrices below mirror backend/app/rbac.py).
insert into public.roles (slug, name, description, colour, is_preset, is_protected) values
  ('super_admin', 'Super Admin',
   'Full access to every page and action. Protected: cannot be edited or deleted.',
   '#7C3AED', true, true),
  ('hr', 'HR',
   'People operations: employees, attendance, leaves and departments.',
   '#DB2777', true, false),
  ('finance', 'Finance',
   'Payroll and money: runs, payslips, invoices and exports.',
   '#059669', true, false),
  ('manager', 'Manager',
   'Team lead: approves attendance/leaves, owns projects.',
   '#2563EB', true, false),
  ('employee', 'Employee',
   'Self-service: own attendance, leaves, payslips, projects and chat.',
   '#64748B', true, false)
on conflict (slug) do nothing;

-- Full matrix for every preset: one row per page/action. Super admin is
-- all-granted; other presets grant only the listed cells (granting a
-- non-view action implies view, already reflected in the list).
insert into public.role_permissions (role_id, permission_id, granted)
select r.id, p.id,
       (r.slug = 'super_admin' or g.slug is not null) as granted
from public.roles r
cross join public.permissions p
left join (values
    ('hr', 'dashboard', 'view'),
    ('hr', 'employees', 'view'),
    ('hr', 'employees', 'create'),
    ('hr', 'employees', 'edit'),
    ('hr', 'employees', 'export'),
    ('hr', 'attendance', 'view'),
    ('hr', 'attendance', 'create'),
    ('hr', 'attendance', 'edit'),
    ('hr', 'attendance', 'export'),
    ('hr', 'leaves', 'view'),
    ('hr', 'leaves', 'create'),
    ('hr', 'leaves', 'edit'),
    ('hr', 'leaves', 'approve'),
    ('hr', 'leaves', 'export'),
    ('hr', 'departments', 'view'),
    ('hr', 'departments', 'create'),
    ('hr', 'departments', 'edit'),
    ('hr', 'payroll', 'view'),
    ('hr', 'payroll', 'export'),
    ('hr', 'projects', 'view'),
    ('hr', 'chat', 'view'),
    ('hr', 'chat', 'create'),
    ('hr', 'chat', 'edit'),
    ('hr', 'master', 'view'),
    ('finance', 'dashboard', 'view'),
    ('finance', 'employees', 'view'),
    ('finance', 'employees', 'export'),
    ('finance', 'attendance', 'view'),
    ('finance', 'leaves', 'view'),
    ('finance', 'departments', 'view'),
    ('finance', 'payroll', 'view'),
    ('finance', 'payroll', 'create'),
    ('finance', 'payroll', 'edit'),
    ('finance', 'payroll', 'approve'),
    ('finance', 'payroll', 'export'),
    ('finance', 'projects', 'view'),
    ('finance', 'chat', 'view'),
    ('finance', 'chat', 'create'),
    ('finance', 'chat', 'edit'),
    ('finance', 'master', 'view'),
    ('manager', 'dashboard', 'view'),
    ('manager', 'employees', 'view'),
    ('manager', 'attendance', 'view'),
    ('manager', 'attendance', 'edit'),
    ('manager', 'attendance', 'approve'),
    ('manager', 'attendance', 'export'),
    ('manager', 'leaves', 'view'),
    ('manager', 'leaves', 'approve'),
    ('manager', 'leaves', 'export'),
    ('manager', 'departments', 'view'),
    ('manager', 'payroll', 'view'),
    ('manager', 'projects', 'view'),
    ('manager', 'projects', 'create'),
    ('manager', 'projects', 'edit'),
    ('manager', 'projects', 'delete'),
    ('manager', 'projects', 'approve'),
    ('manager', 'projects', 'export'),
    ('manager', 'chat', 'view'),
    ('manager', 'chat', 'create'),
    ('manager', 'chat', 'edit'),
    ('employee', 'dashboard', 'view'),
    ('employee', 'employees', 'view'),
    ('employee', 'attendance', 'view'),
    ('employee', 'attendance', 'create'),
    ('employee', 'leaves', 'view'),
    ('employee', 'leaves', 'create'),
    ('employee', 'leaves', 'edit'),
    ('employee', 'departments', 'view'),
    ('employee', 'payroll', 'view'),
    ('employee', 'projects', 'view'),
    ('employee', 'projects', 'create'),
    ('employee', 'projects', 'edit'),
    ('employee', 'chat', 'view'),
    ('employee', 'chat', 'create'),
    ('employee', 'chat', 'edit')
  ) as g(slug, page, action)
  on g.slug = r.slug and g.page = p.page and g.action = p.action
where r.is_preset
on conflict (role_id, permission_id) do nothing;

-- Backfill assignments from the legacy employees.role column
-- ('admin' -> super_admin). employees.role stays for now; drop it in a
-- later migration once the backend reads employee_roles exclusively.
insert into public.employee_roles (employee_id, role_id)
select e.id, r.id
from public.employees e
join public.roles r
  on r.slug = case when e.role = 'admin' then 'super_admin' else e.role end
on conflict (employee_id, role_id) do nothing;
