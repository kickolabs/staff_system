-- =============================================================================
-- MG-OCC · Migration 14 · Permission requests & salary management (Enhancement A)
-- -----------------------------------------------------------------------------
-- Leave rule (plan "Additional features" §1.2), on whole minutes:
--   ≤ 6h 00m            → 0      (exactly 6 hours = no deduction)
--   > 6h (6h 01m+)      → 0.5 day
--   ≥ 12h               → 1 day per full 12 hours, and the REMAINDER follows
--                          the same rule (≤ 6h → +0, > 6h → +0.5)
--   e.g. 13h → 1, 18h → 1, 18h01m → 1.5
-- Management may override the leave value on review.
-- =============================================================================

create type public.permission_status as enum ('pending', 'approved', 'rejected', 'cancelled');

create or replace function public.permission_leave_days(p_minutes integer)
returns numeric
language sql
immutable
as $$
  select case when p_minutes is null or p_minutes <= 0 then 0::numeric
    else (p_minutes / 720)::numeric + case when p_minutes % 720 > 360 then 0.5 else 0 end
  end;
$$;

-- ---------------------------------------------------------------------------
-- permission_requests
-- ---------------------------------------------------------------------------
create table public.permission_requests (
  id                  uuid primary key default gen_random_uuid(),
  employee_id         uuid not null references public.profiles(id) on delete restrict,
  permission_date     date not null,
  start_time          time not null,
  end_time            time not null,
  duration_minutes    integer not null default 0,
  leave_days          numeric(4,1) not null default 0,           -- calculated by the rule
  leave_days_override numeric(4,1) check (leave_days_override is null or leave_days_override between 0 and 31),
  reason              text not null check (char_length(reason) between 3 and 1000),
  remarks             text check (remarks is null or char_length(remarks) <= 2000),
  status              public.permission_status not null default 'pending',
  admin_remarks       text check (admin_remarks is null or char_length(admin_remarks) <= 2000),
  reviewed_by         uuid references public.profiles(id) on delete set null,
  reviewed_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint permission_time_order check (end_time > start_time)
);
create index idx_permission_employee_date on public.permission_requests (employee_id, permission_date desc);
create index idx_permission_status on public.permission_requests (status, permission_date desc);

create table public.permission_approval_history (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.permission_requests(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null check (action in ('submitted', 'edited', 'approved', 'rejected', 'cancelled', 'reopened')),
  from_status public.permission_status,
  to_status   public.permission_status,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index idx_permission_history_request on public.permission_approval_history (request_id, created_at);

create trigger trg_permission_updated before update on public.permission_requests
  for each row execute function public.set_updated_at();
create trigger trg_permission_audit after insert or update or delete on public.permission_requests
  for each row execute function public.write_audit_log();

/** Field rules: duration/leave are always computed here; employees cannot review. */
create or replace function public.guard_permission_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := auth.uid() is null or public.is_super_admin();
begin
  new.duration_minutes := (extract(epoch from (new.end_time - new.start_time)) / 60)::integer;
  new.leave_days := public.permission_leave_days(new.duration_minutes);

  if tg_op = 'INSERT' then
    if not v_admin then
      new.employee_id := auth.uid();
      new.status := 'pending';
      new.leave_days_override := null;
      new.admin_remarks := null;
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
    return new;
  end if;

  if new.employee_id is distinct from old.employee_id then
    raise exception 'The employee of a permission request cannot be changed' using errcode = '42501';
  end if;

  if not v_admin then
    if old.status <> 'pending' then
      raise exception 'Only pending requests can be changed' using errcode = '42501';
    end if;
    if new.status not in ('pending', 'cancelled') then
      raise exception 'Only Management can approve or reject permission requests' using errcode = '42501';
    end if;
    if new.leave_days_override is distinct from old.leave_days_override
       or new.admin_remarks is distinct from old.admin_remarks
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'Review fields are managed by Management' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.status in ('approved', 'rejected') and new.status is distinct from old.status then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
create trigger trg_permission_guard before insert or update on public.permission_requests
  for each row execute function public.guard_permission_request();

create or replace function public.log_permission_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid := (select p.id from public.profiles p where p.id = auth.uid());
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'submitted';
  elsif new.status is distinct from old.status then
    v_action := case new.status
      when 'approved' then 'approved' when 'rejected' then 'rejected'
      when 'cancelled' then 'cancelled' else 'reopened' end;
  elsif (new.permission_date, new.start_time, new.end_time, new.reason, new.remarks, new.leave_days_override, new.admin_remarks)
        is distinct from
        (old.permission_date, old.start_time, old.end_time, old.reason, old.remarks, old.leave_days_override, old.admin_remarks) then
    v_action := 'edited';
  else
    return new;
  end if;

  insert into public.permission_approval_history (request_id, actor_id, action, from_status, to_status, details)
  values (
    new.id, v_actor, v_action,
    case when tg_op = 'UPDATE' then old.status end, new.status,
    jsonb_build_object(
      'permission_date', new.permission_date, 'start_time', new.start_time, 'end_time', new.end_time,
      'duration_minutes', new.duration_minutes, 'leave_days', new.leave_days,
      'leave_days_override', new.leave_days_override, 'admin_remarks', new.admin_remarks
    )
  );

  -- Notifications
  if v_action = 'submitted' then
    perform public.emit_notification_event(
      'attendance.permission_requested',
      'permission:' || new.id || ':submitted',
      'attendance', v_actor,
      'MG-OCC – PERMISSION REQUEST',
      'Employee: ' || public.profile_name(new.employee_id) || E'\n' ||
      'Date: ' || to_char(new.permission_date, 'DD-Mon-YYYY') || E'\n' ||
      'Time: ' || to_char(new.start_time, 'HH12:MI AM') || ' – ' || to_char(new.end_time, 'HH12:MI AM') || E'\n' ||
      'Duration: ' || (new.duration_minutes / 60) || 'h ' || lpad((new.duration_minutes % 60)::text, 2, '0') || 'm' || E'\n' ||
      'Leave: ' || case when new.leave_days = 0 then 'No deduction' else new.leave_days || ' day(s)' end || E'\n' ||
      'Reason: ' || left(new.reason, 200) || E'\n' ||
      'Action Required: Management Review',
      '/attendance/permissions/' || new.id,
      '{}'::jsonb
    );
  elsif v_action in ('approved', 'rejected') then
    perform public.emit_notification_event(
      'attendance.permission_' || v_action,
      'permission:' || new.id || ':' || v_action || ':' || extract(epoch from now()),
      'attendance', v_actor,
      'Permission request ' || v_action,
      to_char(new.permission_date, 'DD-Mon-YYYY') || ' · ' || to_char(new.start_time, 'HH12:MI AM') || ' – ' ||
        to_char(new.end_time, 'HH12:MI AM') || coalesce(E'\nRemarks: ' || new.admin_remarks, ''),
      '/attendance/permissions/' || new.id,
      '{}'::jsonb,
      array[new.employee_id]
    );
  end if;
  return new;
end;
$$;
create trigger trg_permission_history after insert or update on public.permission_requests
  for each row execute function public.log_permission_history();

-- ---------------------------------------------------------------------------
-- Salary (Management only – no employee access at all)
-- ---------------------------------------------------------------------------
create table public.employee_salary_details (
  id                     uuid primary key default gen_random_uuid(),
  employee_id            uuid not null unique references public.profiles(id) on delete restrict,
  monthly_salary         numeric(12,2) not null check (monthly_salary >= 0),
  salary_effective_date  date not null,
  working_days_per_month integer not null default 26 check (working_days_per_month between 1 and 31),
  working_hours_per_day  numeric(4,2) not null default 8 check (working_hours_per_day > 0 and working_hours_per_day <= 24),
  currency               char(3) not null default 'INR',
  remarks                text check (remarks is null or char_length(remarks) <= 1000),
  updated_by             uuid references public.profiles(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- Every salary version, so past months are calculated with the salary valid then.
create table public.employee_salary_history (
  id                     uuid primary key default gen_random_uuid(),
  employee_id            uuid not null references public.profiles(id) on delete restrict,
  monthly_salary         numeric(12,2) not null,
  salary_effective_date  date not null,
  working_days_per_month integer not null,
  working_hours_per_day  numeric(4,2) not null,
  changed_by             uuid references public.profiles(id) on delete set null,
  created_at             timestamptz not null default now()
);
create index idx_salary_history_employee on public.employee_salary_history (employee_id, salary_effective_date desc, created_at desc);

-- Saved monthly calculations (salary statements)
create table public.salary_calculations (
  id                     uuid primary key default gen_random_uuid(),
  employee_id            uuid not null references public.profiles(id) on delete restrict,
  salary_month           date not null check (extract(day from salary_month) = 1),
  monthly_salary         numeric(12,2) not null,
  working_days_per_month integer not null,
  daily_salary           numeric(12,2) not null,
  leave_days             numeric(5,1) not null,
  total_deduction        numeric(12,2) not null,
  net_salary             numeric(12,2) not null,
  permission_ids         uuid[] not null default '{}',
  calculated_by          uuid references public.profiles(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (employee_id, salary_month)
);

create trigger trg_salary_updated before update on public.employee_salary_details
  for each row execute function public.set_updated_at();
create trigger trg_salary_calc_updated before update on public.salary_calculations
  for each row execute function public.set_updated_at();
create trigger trg_salary_audit after insert or update or delete on public.employee_salary_details
  for each row execute function public.write_audit_log();
create trigger trg_salary_calc_audit after insert or update or delete on public.salary_calculations
  for each row execute function public.write_audit_log();

create or replace function public.track_salary_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if tg_op = 'INSERT'
     or (new.monthly_salary, new.salary_effective_date, new.working_days_per_month, new.working_hours_per_day)
        is distinct from (old.monthly_salary, old.salary_effective_date, old.working_days_per_month, old.working_hours_per_day) then
    insert into public.employee_salary_history (employee_id, monthly_salary, salary_effective_date, working_days_per_month, working_hours_per_day, changed_by)
    values (new.employee_id, new.monthly_salary, new.salary_effective_date, new.working_days_per_month, new.working_hours_per_day, auth.uid());
  end if;
  return new;
end;
$$;
create trigger trg_salary_history before insert or update on public.employee_salary_details
  for each row execute function public.track_salary_history();

/**
 * Salary for one employee and month (Management only).
 * Uses the salary version in force at the END of the month and the APPROVED
 * permissions dated in that month (override value when Management set one).
 */
create or replace function public.calculate_salary(p_employee uuid, p_month date)
returns table (
  employee_id uuid, salary_month date, has_salary boolean, monthly_salary numeric, working_days_per_month integer,
  working_hours_per_day numeric, daily_salary numeric, half_day_salary numeric, hourly_salary numeric,
  leave_days numeric, total_deduction numeric, net_salary numeric, permission_ids uuid[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_last  date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  h       public.employee_salary_history;
  v_daily numeric;
  v_leave numeric;
  v_ids   uuid[];
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  select * into h from public.employee_salary_history s
  where s.employee_id = p_employee and s.salary_effective_date <= v_last
  order by s.salary_effective_date desc, s.created_at desc
  limit 1;

  select coalesce(sum(coalesce(r.leave_days_override, r.leave_days)), 0), coalesce(array_agg(r.id), '{}')
    into v_leave, v_ids
  from public.permission_requests r
  where r.employee_id = p_employee and r.status = 'approved' and r.permission_date between v_first and v_last;

  if h.id is null then
    return query select p_employee, v_first, false, null::numeric, null::integer, null::numeric, null::numeric,
      null::numeric, null::numeric, v_leave, null::numeric, null::numeric, v_ids;
    return;
  end if;

  v_daily := round(h.monthly_salary / h.working_days_per_month, 2);
  return query select
    p_employee, v_first, true, h.monthly_salary, h.working_days_per_month, h.working_hours_per_day,
    v_daily, round(v_daily / 2, 2), round(v_daily / h.working_hours_per_day, 2),
    v_leave, round(v_daily * v_leave, 2), greatest(0, round(h.monthly_salary - v_daily * v_leave, 2)), v_ids;
end;
$$;
revoke all on function public.calculate_salary(uuid, date) from public, anon;
grant execute on function public.calculate_salary(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.permission_requests enable row level security;
alter table public.permission_approval_history enable row level security;
alter table public.employee_salary_details enable row level security;
alter table public.employee_salary_history enable row level security;
alter table public.salary_calculations enable row level security;

create policy permission_select on public.permission_requests for select to authenticated
  using ((select public.is_super_admin())
         or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy permission_insert on public.permission_requests for insert to authenticated
  with check ((select public.is_super_admin())
              or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy permission_update on public.permission_requests for update to authenticated
  using ((select public.is_super_admin())
         or ((select public.is_active_user()) and employee_id = (select auth.uid()) and status = 'pending'))
  with check ((select public.is_super_admin())
              or ((select public.is_active_user()) and employee_id = (select auth.uid())));
-- No DELETE policy: requests are cancelled, never deleted.

create policy permission_history_select on public.permission_approval_history for select to authenticated
  using ((select public.is_super_admin())
         or exists (select 1 from public.permission_requests r
                    where r.id = request_id and r.employee_id = (select auth.uid())));

create policy salary_admin on public.employee_salary_details for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy salary_history_admin on public.employee_salary_history for select to authenticated
  using ((select public.is_super_admin()));
create policy salary_calc_admin on public.salary_calculations for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

revoke all on public.employee_salary_details, public.employee_salary_history, public.salary_calculations from anon;
