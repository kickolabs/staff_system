-- =============================================================================
-- MG-OCC · Migration 1 · Core identity, roles, permissions, settings, audit
-- =============================================================================
-- Security model
--   * Every user is a row in public.profiles keyed by auth.users.id.
--   * profiles.role is either 'super_admin' (Management) or 'employee'
--     (Ajay, Bibin, future staff). Employee isolation is enforced by row
--     ownership in RLS, so Ajay and Bibin can never read each other's records.
--   * Helper functions below are SECURITY DEFINER so RLS policies can call
--     them without recursive RLS on profiles.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'employee');
create type public.account_status as enum ('active', 'inactive');

-- ---------------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- roles / permissions (catalogue for fine-grained permission management)
-- ---------------------------------------------------------------------------
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  key         public.app_role not null unique,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.permissions (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique check (key ~ '^[a-z0-9_]+\.[a-z0-9_]+$'),
  description text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.role_permissions (
  role_id       uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create trigger trg_roles_updated before update on public.roles
  for each row execute function public.set_updated_at();
create trigger trg_permissions_updated before update on public.permissions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  full_name      text not null check (char_length(full_name) between 2 and 120),
  employee_id    text not null unique check (char_length(employee_id) between 2 and 32),
  email          text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  designation    text,
  department     text,
  joining_date   date,
  role           public.app_role not null default 'employee',
  status         public.account_status not null default 'active',
  avatar_path    text,
  last_active_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index idx_profiles_role_status on public.profiles (role, status);

create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Security helper functions
-- ---------------------------------------------------------------------------
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active'
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin' and p.status = 'active'
  );
$$;

create or replace function public.has_permission(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles pr
    join public.roles r on r.key = pr.role
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions pe on pe.id = rp.permission_id
    where pr.id = auth.uid() and pr.status = 'active' and pe.key = p_key
  );
$$;

revoke all on function public.is_active_user() from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.has_permission(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Profile column guard: employees may only edit their own phone & avatar.
-- Role, status, identity and HR fields are Management-only. This stops an
-- employee from promoting themselves via a crafted API request.
-- Service-role (auth.uid() is null) is trusted server-side code.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_super_admin() then
    -- Management may not demote/deactivate itself into a lock-out.
    if auth.uid() = old.id and (new.role <> 'super_admin' or new.status <> 'active') then
      raise exception 'You cannot remove your own Super Admin access' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.role         is distinct from old.role
  or new.status       is distinct from old.status
  or new.employee_id  is distinct from old.employee_id
  or new.email        is distinct from old.email
  or new.full_name    is distinct from old.full_name
  or new.designation  is distinct from old.designation
  or new.department   is distinct from old.department
  or new.joining_date is distinct from old.joining_date then
    raise exception 'Only Management can change these profile fields' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- New rows created by a non-admin can never be super_admin.
create or replace function public.guard_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Only Management can create staff profiles' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_guard_insert before insert on public.profiles
  for each row execute function public.guard_profile_insert();

-- ---------------------------------------------------------------------------
-- Organisation settings (single row)
-- ---------------------------------------------------------------------------
create table public.org_settings (
  id                        boolean primary key default true check (id),
  organisation_name         text not null default 'Maverick Ghouse – Education Immigration and Legal Consultancy Services',
  portal_url                text not null default 'https://staff.maverickghouse.com',
  timezone                  text not null default 'Asia/Kolkata',
  expected_check_in         time not null default '09:30',
  check_in_alert_time       time not null default '10:00',
  expected_lunch_out        time not null default '13:00',
  expected_lunch_in         time not null default '14:00',
  expected_check_out        time not null default '18:30',
  attendance_reminder_time  time not null default '19:30',
  reminder_interval_minutes integer not null default 60 check (reminder_interval_minutes between 5 and 1440),
  working_days              smallint[] not null default '{1,2,3,4,5,6}', -- ISO dow: 1=Mon … 7=Sun
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create or replace function public.validate_org_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown timezone: %', new.timezone using errcode = '22023';
  end if;
  if new.check_in_alert_time < new.expected_check_in then
    raise exception 'Check-in alert time must be after the expected check-in time' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger trg_org_settings_validate before insert or update on public.org_settings
  for each row execute function public.validate_org_settings();

insert into public.org_settings default values;

create trigger trg_org_settings_updated before update on public.org_settings
  for each row execute function public.set_updated_at();

-- Current organisation-local date (used for attendance work days).
create or replace function public.org_today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone (select timezone from public.org_settings limit 1))::date;
$$;

-- ---------------------------------------------------------------------------
-- audit_logs – append-only record of changes to business tables
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name  text not null,
  record_id   uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create index idx_audit_logs_table_record on public.audit_logs (table_name, record_id);
create index idx_audit_logs_actor_created on public.audit_logs (actor_id, created_at desc);
create index idx_audit_logs_created on public.audit_logs (created_at desc);

-- Safe text → uuid cast (null when not a uuid). Also used by storage policies.
create or replace function public.try_uuid(p text)
returns uuid
language plpgsql
immutable
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record_id uuid;
begin
  -- Not every audited table has a uuid "id" (e.g. org_settings, role_permissions).
  v_record_id := public.try_uuid(
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id'
  );

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
  values (
    (select p.id from public.profiles p where p.id = auth.uid()),
    tg_op,
    tg_table_name,
    v_record_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger trg_profiles_audit after insert or delete on public.profiles
  for each row execute function public.write_audit_log();
-- Skip pure "last active" heartbeats so the audit log stays meaningful.
create trigger trg_profiles_audit_update after update on public.profiles
  for each row
  when ((old.full_name, old.employee_id, old.email, old.phone, old.designation, old.department,
         old.joining_date, old.role, old.status, old.avatar_path)
        is distinct from
        (new.full_name, new.employee_id, new.email, new.phone, new.designation, new.department,
         new.joining_date, new.role, new.status, new.avatar_path))
  execute function public.write_audit_log();
create trigger trg_org_settings_audit after update on public.org_settings
  for each row execute function public.write_audit_log();
create trigger trg_role_permissions_audit after insert or delete on public.role_permissions
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- Seed role & permission catalogue
-- ---------------------------------------------------------------------------
insert into public.roles (key, name, description) values
  ('super_admin', 'Management – Super Admin', 'Full organisation-wide visibility and control'),
  ('employee',    'Employee',                 'Access limited to own and assigned records');

insert into public.permissions (key, description) values
  ('dashboard.view_all',       'View organisation-wide dashboards'),
  ('tasks.create',             'Create tasks'),
  ('tasks.assign',             'Assign tasks to any employee'),
  ('tasks.view_all',           'View all tasks'),
  ('attendance.record',        'Record own attendance'),
  ('attendance.view_all',      'View all attendance'),
  ('attendance.verify',        'Verify attendance records'),
  ('finance.submit',           'Submit financial records'),
  ('finance.review',           'Approve or reject financial records'),
  ('finance.view_all',         'View all financial records'),
  ('meetings.manage',          'Create and manage meetings'),
  ('b2b.manage',               'Add, edit and assign B2B partners'),
  ('staff.manage',             'Create and manage staff accounts'),
  ('announcements.manage',     'Create and publish announcements'),
  ('reports.view_all',         'Generate organisation-wide reports'),
  ('reports.view_own',         'Generate own task reports'),
  ('settings.manage',          'Manage system and notification settings'),
  ('audit.view',               'View audit logs');

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r join public.permissions p
  on p.key in ('tasks.create', 'attendance.record', 'finance.submit', 'reports.view_own')
where r.key = 'employee';
