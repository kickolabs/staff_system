-- =============================================================================
-- MG-OCC · Migration 23 · Staff company name
-- Adds profiles.company_name (the company a staff member works for, e.g. shown
-- as "Name (Company)" in task allocation). Department is unchanged.
-- Only Management can set or change it (guard trigger + existing RLS).
-- =============================================================================

alter table public.profiles add column if not exists company_name text
  check (company_name is null or char_length(company_name) between 1 and 120);

-- Field rules: same as migration 16, plus company_name (Management only).
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_super_admin() then
    if auth.uid() = old.id and (new.role <> 'super_admin' or new.status <> 'active') then
      raise exception 'You cannot remove your own Super Admin access' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.role          is distinct from old.role
  or new.status        is distinct from old.status
  or new.employee_id   is distinct from old.employee_id
  or new.email         is distinct from old.email
  or new.full_name     is distinct from old.full_name
  or new.designation   is distinct from old.designation
  or new.department    is distinct from old.department
  or new.company_name  is distinct from old.company_name
  or new.joining_date  is distinct from old.joining_date
  or new.date_of_birth is distinct from old.date_of_birth then
    raise exception 'Only Management can change these profile fields' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Audit company name changes like the other profile fields.
drop trigger if exists trg_profiles_audit_update on public.profiles;
create trigger trg_profiles_audit_update after update on public.profiles
  for each row
  when ((old.full_name, old.employee_id, old.email, old.phone, old.designation, old.department, old.company_name,
         old.joining_date, old.role, old.status, old.avatar_path)
        is distinct from
        (new.full_name, new.employee_id, new.email, new.phone, new.designation, new.department, new.company_name,
         new.joining_date, new.role, new.status, new.avatar_path))
  execute function public.write_audit_log();

-- Staff-update notification also fires when the company name changes.
create or replace function public.notify_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select p.id from public.profiles p where p.id = auth.uid());
  v_type     text;
  v_activity text;
begin
  if tg_op = 'INSERT' then
    v_type := 'staff.created'; v_activity := 'New Staff Account Created';
  elsif new.status is distinct from old.status then
    v_type := 'staff.' || case when new.status = 'active' then 'activated' else 'deactivated' end;
    v_activity := 'Account ' || initcap(new.status::text);
  elsif new.role is distinct from old.role then
    v_type := 'staff.role_changed'; v_activity := 'Role Changed to ' || initcap(replace(new.role::text, '_', ' '));
  elsif (new.full_name, new.phone, new.designation, new.department, new.company_name, new.joining_date, new.email, new.avatar_path)
        is distinct from
        (old.full_name, old.phone, old.designation, old.department, old.company_name, old.joining_date, old.email, old.avatar_path) then
    v_type := 'staff.profile_updated'; v_activity := 'Profile Updated';
  else
    return new; -- e.g. last_active_at heartbeat: not notification-worthy
  end if;

  perform public.emit_notification_event(
    v_type,
    'profile:' || new.id || ':' || tg_op || ':' || extract(epoch from new.updated_at),
    'staff', v_actor,
    'MG-OCC – STAFF UPDATE',
    'Staff: ' || new.full_name || ' (' || new.employee_id || ')' || E'\n' ||
    'Activity: ' || v_activity || E'\n' ||
    'By: ' || public.profile_name(v_actor) || E'\n' ||
    'Date: ' || public.org_format_date(now()) || ' ' || public.org_format_time(now()),
    '/staff/' || new.id,
    jsonb_build_object('subject_profile_id', new.id)
  );
  return new;
end;
$$;

-- Directory now includes the company name (shown next to names in task
-- allocation). Still no contact or HR data. Return type changes → recreate.
drop function if exists public.staff_directory();
create function public.staff_directory()
returns table (id uuid, full_name text, designation text, role public.app_role, status public.account_status, company_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.designation, p.role, p.status, p.company_name
  from public.profiles p
  where (select public.is_active_user())
    and (p.status = 'active' or (select public.is_super_admin()))
  order by p.role desc, p.full_name;
$$;
revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;
