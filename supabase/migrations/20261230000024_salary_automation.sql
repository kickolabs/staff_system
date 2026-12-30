-- =============================================================================
-- MG-OCC · Migration 24 · Automated monthly salary, holidays & salary payments
-- Extends Salary Management (migration 14) and Attendance:
--   * 30-day default salary basis (daily = monthly ÷ 30)
--   * weekly holidays (non-working days in org_settings.working_days → Sunday)
--     and Management-confirmed company holidays are paid, never absences
--   * missing attendance is NEVER deducted automatically: Management reviews
--     and classifies it (unpaid / half day unpaid / paid leave)
--   * days before the joining / first salary date are deducted
--   * monthly records (salary_calculations) are generated automatically, kept
--     up to date by triggers, start Unpaid and are frozen once Paid
--   * payments, corrections and holidays keep full history
--   * daily reminders (server-side pg_cron) for the month just ended until Paid
-- Salary data stays Super Admin only.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings & defaults
-- ---------------------------------------------------------------------------
alter table public.employee_salary_details alter column working_days_per_month set default 30;
alter table public.org_settings add column if not exists salary_reminder_time time not null default '10:00';

alter table public.notification_events drop constraint if exists notification_events_category_check;
alter table public.notification_events add constraint notification_events_category_check
  check (category in ('task', 'attendance', 'finance', 'meeting', 'b2b', 'staff', 'announcement', 'system', 'event', 'reminder', 'bill', 'salary'));

-- ---------------------------------------------------------------------------
-- Company holidays (paid). One current decision per date; history kept.
--   holiday   – confirmed company holiday (paid)
--   dismissed – reviewed: NOT a holiday (stops the "possible holiday" flag)
--   removed   – an earlier decision withdrawn (kept for history)
-- ---------------------------------------------------------------------------
create table public.company_holidays (
  id             uuid primary key default gen_random_uuid(),
  holiday_date   date not null,
  name           text not null default 'Company holiday' check (char_length(name) between 2 and 120),
  status         text not null default 'holiday' check (status in ('holiday', 'dismissed', 'removed')),
  notes          text check (notes is null or char_length(notes) <= 500),
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  removed_by     uuid references public.profiles(id) on delete set null,
  removed_at     timestamptz,
  removed_reason text check (removed_reason is null or char_length(removed_reason) <= 500)
);
create unique index uq_company_holiday_current on public.company_holidays (holiday_date) where status in ('holiday', 'dismissed');
create index idx_company_holidays_date on public.company_holidays (holiday_date);

-- Management's classification of a missing working day for one employee.
create table public.attendance_absence_reviews (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.profiles(id) on delete cascade,
  absence_date   date not null,
  classification text not null check (classification in ('unpaid_leave', 'half_day_unpaid', 'paid_leave')),
  remarks        text check (remarks is null or char_length(remarks) <= 500),
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz not null default now(),
  unique (employee_id, absence_date)
);

-- ---------------------------------------------------------------------------
-- Monthly salary records: extend the existing salary_calculations table
-- ---------------------------------------------------------------------------
alter table public.salary_calculations
  add column if not exists month_days            integer not null default 0,
  add column if not exists attendance_days       integer not null default 0,
  add column if not exists weekly_holidays       integer not null default 0,
  add column if not exists company_holidays      integer not null default 0,
  add column if not exists before_joining_days   integer not null default 0,
  add column if not exists review_days           integer not null default 0,
  add column if not exists unpaid_leave_days     numeric(5,1) not null default 0,
  add column if not exists permission_leave_days numeric(5,1) not null default 0,
  add column if not exists payment_status        text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  add column if not exists paid_amount           numeric(12,2),
  add column if not exists paid_on               date,
  add column if not exists paid_by               uuid references public.profiles(id) on delete set null,
  add column if not exists paid_at               timestamptz,
  add column if not exists recalculated_net      numeric(12,2),
  add column if not exists recalculated_at       timestamptz,
  add column if not exists last_calculated_at    timestamptz not null default now();
create index if not exists idx_salary_calc_status on public.salary_calculations (payment_status, salary_month);

-- Payments (append-only; a mistaken payment is voided with a reason, never deleted)
create table public.salary_payments (
  id               uuid primary key default gen_random_uuid(),
  salary_record_id uuid not null references public.salary_calculations(id) on delete restrict,
  employee_id      uuid not null references public.profiles(id) on delete restrict,
  salary_month     date not null,
  amount           numeric(12,2) not null check (amount > 0),
  paid_on          date not null,
  payment_method   public.payment_method,
  reference        text check (reference is null or char_length(reference) <= 200),
  remarks          text check (remarks is null or char_length(remarks) <= 1000),
  status           text not null default 'recorded' check (status in ('recorded', 'voided')),
  recorded_by      uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  voided_by        uuid references public.profiles(id) on delete set null,
  voided_at        timestamptz,
  void_reason      text check (void_reason is null or char_length(void_reason) <= 500)
);
create index idx_salary_payments_record on public.salary_payments (salary_record_id, created_at desc);

-- Corrections applied to a PAID month (old and new figures + reason)
create table public.salary_corrections (
  id               uuid primary key default gen_random_uuid(),
  salary_record_id uuid not null references public.salary_calculations(id) on delete restrict,
  old_values       jsonb not null,
  new_values       jsonb not null,
  reason           text not null check (char_length(reason) between 3 and 500),
  corrected_by     uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index idx_salary_corrections_record on public.salary_corrections (salary_record_id, created_at desc);

create trigger trg_company_holidays_audit after insert or update or delete on public.company_holidays
  for each row execute function public.write_audit_log();
create trigger trg_absence_reviews_audit after insert or update or delete on public.attendance_absence_reviews
  for each row execute function public.write_audit_log();
create trigger trg_salary_payments_audit after insert or update or delete on public.salary_payments
  for each row execute function public.write_audit_log();
create trigger trg_salary_corrections_audit after insert on public.salary_corrections
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- RLS. Holidays are visible to staff (attendance shows them); everything else
-- is Super Admin only. Salary records/payments/corrections: read only – all
-- writes go through the checked functions below.
-- ---------------------------------------------------------------------------
alter table public.company_holidays enable row level security;
alter table public.attendance_absence_reviews enable row level security;
alter table public.salary_payments enable row level security;
alter table public.salary_corrections enable row level security;

create policy company_holidays_select on public.company_holidays for select to authenticated
  using ((select public.is_active_user()));
create policy company_holidays_insert on public.company_holidays for insert to authenticated
  with check ((select public.is_super_admin()));
create policy company_holidays_update on public.company_holidays for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy absence_reviews_admin on public.attendance_absence_reviews for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy salary_payments_select on public.salary_payments for select to authenticated
  using ((select public.is_super_admin()));
create policy salary_corrections_select on public.salary_corrections for select to authenticated
  using ((select public.is_super_admin()));

drop policy if exists salary_calc_admin on public.salary_calculations;
create policy salary_calc_select on public.salary_calculations for select to authenticated
  using ((select public.is_super_admin()));

revoke all on public.company_holidays, public.attendance_absence_reviews, public.salary_payments, public.salary_corrections from anon;

-- Holiday field rules: date fixed; only "remove" changes an existing decision.
create or replace function public.guard_company_holiday()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if new.status = 'removed' then
      raise exception 'A new holiday decision cannot start as removed' using errcode = '22023';
    end if;
    new.removed_by := null; new.removed_at := null; new.removed_reason := null;
    return new;
  end if;
  if new.holiday_date is distinct from old.holiday_date or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Holiday date and creator cannot be changed' using errcode = '42501';
  end if;
  if old.status = 'removed' then
    raise exception 'A removed holiday decision cannot be changed' using errcode = '42501';
  end if;
  if new.status = 'removed' then
    if coalesce(char_length(trim(new.removed_reason)), 0) < 3 then
      raise exception 'Give a reason for removing this holiday decision' using errcode = '22023';
    end if;
    new.removed_by := auth.uid();
    new.removed_at := now();
  elsif new.status <> old.status then
    raise exception 'Remove the decision first, then record a new one' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_company_holidays_guard before insert or update on public.company_holidays
  for each row execute function public.guard_company_holiday();

create or replace function public.stamp_absence_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reviewed_by := coalesce(auth.uid(), new.reviewed_by);
  new.reviewed_at := now();
  return new;
end;
$$;
create trigger trg_absence_reviews_stamp before insert or update on public.attendance_absence_reviews
  for each row execute function public.stamp_absence_review();

-- ---------------------------------------------------------------------------
-- Day-by-day classification (internal; single source of truth)
-- Deduction days per date (never more than one rule per date → no double
-- deduction):
--   before joining / first salary date ........ 1
--   weekly holiday, company holiday ............ 0 (paid)
--   present ................................... approved permission leave
--   unpaid leave / half day unpaid ............ max(1 / 0.5, permission leave)
--   paid leave ................................. 0
--   not reviewed: approved permission leave, else 0 ("to review")
-- ---------------------------------------------------------------------------
create or replace function public.salary_days_internal(p_employee uuid, p_month date)
returns table (day date, kind text, deduction numeric, permission_days numeric, attendance_id uuid, classification text, holiday_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select date_trunc('month', p_month)::date as m1,
           (date_trunc('month', p_month) + interval '1 month - 1 day')::date as m2,
           public.org_today() as today,
           (select s.working_days from public.org_settings s limit 1) as wd,
           greatest(coalesce(p.joining_date, '-infinity'::date),
                    coalesce((select min(h.salary_effective_date) from public.employee_salary_history h where h.employee_id = p_employee), '-infinity'::date)) as start_date
    from public.profiles p
    where p.id = p_employee
  ),
  x as (
    select g.d::date as d, b.today, b.start_date,
           (extract(isodow from g.d)::smallint = any (b.wd)) as working,
           (select ch.name from public.company_holidays ch where ch.holiday_date = g.d::date and ch.status = 'holiday' limit 1) as hol,
           (select a.id from public.attendance a where a.employee_id = p_employee and a.work_date = g.d::date and a.check_in_at is not null limit 1) as att,
           (select coalesce(sum(coalesce(r.leave_days_override, r.leave_days)), 0) from public.permission_requests r
             where r.employee_id = p_employee and r.status = 'approved' and r.permission_date = g.d::date)::numeric as perm,
           (select rv.classification from public.attendance_absence_reviews rv where rv.employee_id = p_employee and rv.absence_date = g.d::date) as cls
    from bounds b
    cross join lateral generate_series(b.m1, b.m2, interval '1 day') g(d)
  )
  select x.d,
    case when x.d < x.start_date then 'before_joining'
         when not x.working then 'weekly_holiday'
         when x.hol is not null then 'company_holiday'
         when x.att is not null then 'present'
         when x.cls is not null then x.cls
         when x.perm > 0 then 'permission_leave'
         when x.d >= x.today then 'upcoming'
         else 'absent_review' end,
    (case when x.d < x.start_date then 1
          when not x.working or x.hol is not null then 0
          when x.att is not null then x.perm
          when x.cls = 'unpaid_leave' then greatest(1, x.perm)
          when x.cls = 'half_day_unpaid' then greatest(0.5, x.perm)
          when x.cls = 'paid_leave' then 0
          else x.perm end)::numeric,
    x.perm, x.att, x.cls, x.hol
  from x
  order by x.d;
$$;
revoke all on function public.salary_days_internal(uuid, date) from public, anon, authenticated;

-- Totals for one employee and month (internal).
create or replace function public.salary_compute(p_employee uuid, p_month date)
returns table (
  employee_id uuid, salary_month date, has_salary boolean, monthly_salary numeric, working_days_per_month integer,
  working_hours_per_day numeric, daily_salary numeric, half_day_salary numeric, hourly_salary numeric,
  leave_days numeric, total_deduction numeric, net_salary numeric, permission_ids uuid[],
  month_days integer, attendance_days integer, weekly_holidays integer, company_holidays integer,
  before_joining_days integer, review_days integer, unpaid_leave_days numeric, permission_leave_days numeric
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
  t       record;
  v_ids   uuid[];
  v_deduct numeric;
begin
  select * into h from public.employee_salary_history s
  where s.employee_id = p_employee and s.salary_effective_date <= v_last
  order by s.salary_effective_date desc, s.created_at desc
  limit 1;

  select count(*)::integer as n,
         count(*) filter (where d.kind = 'present')::integer as present,
         count(*) filter (where d.kind = 'weekly_holiday')::integer as weekly,
         count(*) filter (where d.kind = 'company_holiday')::integer as company,
         count(*) filter (where d.kind = 'before_joining')::integer as before_joining,
         count(*) filter (where d.kind = 'absent_review')::integer as review,
         coalesce(sum(d.deduction) filter (where d.kind in ('unpaid_leave', 'half_day_unpaid')), 0) as unpaid,
         coalesce(sum(d.deduction) filter (where d.kind in ('present', 'permission_leave')), 0) as perm,
         coalesce(sum(d.deduction), 0) as total
    into t
  from public.salary_days_internal(p_employee, v_first) d;

  select coalesce(array_agg(r.id), '{}') into v_ids
  from public.permission_requests r
  where r.employee_id = p_employee and r.status = 'approved' and r.permission_date between v_first and v_last;

  if h.id is null then
    return query select p_employee, v_first, false, null::numeric, null::integer, null::numeric, null::numeric,
      null::numeric, null::numeric, t.total, null::numeric, null::numeric, v_ids,
      t.n, t.present, t.weekly, t.company, t.before_joining, t.review, t.unpaid, t.perm;
    return;
  end if;

  -- Deduction from the exact ratio (avoids rounding drift: 30 days of ₹833.33 ≠ ₹25,000).
  v_deduct := least(h.monthly_salary, round(h.monthly_salary * t.total / h.working_days_per_month, 2));
  return query select
    p_employee, v_first, true, h.monthly_salary, h.working_days_per_month, h.working_hours_per_day,
    round(h.monthly_salary / h.working_days_per_month, 2),
    round(h.monthly_salary / h.working_days_per_month / 2, 2),
    round(h.monthly_salary / h.working_days_per_month / h.working_hours_per_day, 2),
    t.total, v_deduct, greatest(0, h.monthly_salary - v_deduct), v_ids,
    t.n, t.present, t.weekly, t.company, t.before_joining, t.review, t.unpaid, t.perm;
end;
$$;
revoke all on function public.salary_compute(uuid, date) from public, anon, authenticated;

-- Public, Management-only views of the calculation.
drop function if exists public.calculate_salary(uuid, date);
create function public.calculate_salary(p_employee uuid, p_month date)
returns table (
  employee_id uuid, salary_month date, has_salary boolean, monthly_salary numeric, working_days_per_month integer,
  working_hours_per_day numeric, daily_salary numeric, half_day_salary numeric, hourly_salary numeric,
  leave_days numeric, total_deduction numeric, net_salary numeric, permission_ids uuid[],
  month_days integer, attendance_days integer, weekly_holidays integer, company_holidays integer,
  before_joining_days integer, review_days integer, unpaid_leave_days numeric, permission_leave_days numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query select * from public.salary_compute(p_employee, p_month);
end;
$$;
revoke all on function public.calculate_salary(uuid, date) from public, anon;
grant execute on function public.calculate_salary(uuid, date) to authenticated;

create or replace function public.salary_month_days(p_employee uuid, p_month date)
returns table (day date, kind text, deduction numeric, permission_days numeric, attendance_id uuid, classification text, holiday_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query select * from public.salary_days_internal(p_employee, p_month);
end;
$$;
revoke all on function public.salary_month_days(uuid, date) from public, anon;
grant execute on function public.salary_month_days(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Keep the stored monthly record in step with the live calculation.
-- Unpaid → figures updated. Paid → figures frozen; a difference is only
-- flagged (recalculated_net) for Management to review.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_salary_record(p_employee uuid, p_month date, p_create boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  c       record;
  r       public.salary_calculations;
  v_id    uuid;
  v_by    uuid := case when public.is_super_admin() then auth.uid() end;
begin
  if p_employee is null or v_first > date_trunc('month', public.org_today())::date then
    return null; -- never for future months
  end if;
  select * into c from public.salary_compute(p_employee, v_first);
  select * into r from public.salary_calculations s where s.employee_id = p_employee and s.salary_month = v_first for update;

  if not c.has_salary then
    return r.id;
  end if;

  if r.id is null then
    if not p_create or not exists (select 1 from public.profiles p where p.id = p_employee and p.status = 'active' and p.role = 'employee') then
      return null;
    end if;
    insert into public.salary_calculations (
      employee_id, salary_month, monthly_salary, working_days_per_month, daily_salary, leave_days, total_deduction,
      net_salary, permission_ids, calculated_by, month_days, attendance_days, weekly_holidays, company_holidays,
      before_joining_days, review_days, unpaid_leave_days, permission_leave_days, payment_status, last_calculated_at)
    values (
      p_employee, v_first, c.monthly_salary, c.working_days_per_month, c.daily_salary, c.leave_days, c.total_deduction,
      c.net_salary, c.permission_ids, v_by, c.month_days, c.attendance_days, c.weekly_holidays, c.company_holidays,
      c.before_joining_days, c.review_days, c.unpaid_leave_days, c.permission_leave_days, 'unpaid', now())
    returning id into v_id;
    return v_id;
  end if;

  if r.payment_status = 'unpaid' then
    update public.salary_calculations s set
      monthly_salary = c.monthly_salary, working_days_per_month = c.working_days_per_month, daily_salary = c.daily_salary,
      leave_days = c.leave_days, total_deduction = c.total_deduction, net_salary = c.net_salary,
      permission_ids = c.permission_ids, month_days = c.month_days, attendance_days = c.attendance_days,
      weekly_holidays = c.weekly_holidays, company_holidays = c.company_holidays,
      before_joining_days = c.before_joining_days, review_days = c.review_days,
      unpaid_leave_days = c.unpaid_leave_days, permission_leave_days = c.permission_leave_days,
      calculated_by = coalesce(v_by, s.calculated_by), last_calculated_at = now(),
      recalculated_net = null, recalculated_at = null
    where s.id = r.id
      and (s.monthly_salary, s.working_days_per_month, s.leave_days, s.total_deduction, s.net_salary, s.permission_ids,
           s.month_days, s.attendance_days, s.weekly_holidays, s.company_holidays, s.before_joining_days, s.review_days,
           s.unpaid_leave_days, s.permission_leave_days)
          is distinct from
          (c.monthly_salary, c.working_days_per_month, c.leave_days, c.total_deduction, c.net_salary, c.permission_ids,
           c.month_days, c.attendance_days, c.weekly_holidays, c.company_holidays, c.before_joining_days, c.review_days,
           c.unpaid_leave_days, c.permission_leave_days);
  else
    update public.salary_calculations s set
      recalculated_net = case when (c.net_salary, c.leave_days, c.monthly_salary) is distinct from (s.net_salary, s.leave_days, s.monthly_salary)
                              then c.net_salary end,
      recalculated_at = now()
    where s.id = r.id
      and s.recalculated_net is distinct from
          (case when (c.net_salary, c.leave_days, c.monthly_salary) is distinct from (s.net_salary, s.leave_days, s.monthly_salary)
                then c.net_salary end);
  end if;
  return r.id;
end;
$$;
revoke all on function public.refresh_salary_record(uuid, date, boolean) from public, anon, authenticated;

-- Management: (re)calculate a month now – also creates the record for a past
-- month that has none (e.g. salary entered late).
create or replace function public.recalculate_salary(p_employee uuid, p_month date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if date_trunc('month', p_month) > date_trunc('month', public.org_today()) then
    raise exception 'Salary records cannot be created for future months' using errcode = '22023';
  end if;
  v_id := public.refresh_salary_record(p_employee, p_month, true);
  if v_id is null then
    raise exception 'Set this employee''s salary (effective on or before this month) first' using errcode = '22023';
  end if;
  return v_id;
end;
$$;
revoke all on function public.recalculate_salary(uuid, date) from public, anon;
grant execute on function public.recalculate_salary(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Automatic recalculation when the inputs change
-- ---------------------------------------------------------------------------
create or replace function public.salary_refresh_from_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_emp uuid; v_new_day date; v_old_emp uuid; v_old_day date;
begin
  if tg_table_name = 'attendance' then
    if tg_op <> 'DELETE' then v_new_emp := new.employee_id; v_new_day := new.work_date; end if;
    if tg_op <> 'INSERT' then v_old_emp := old.employee_id; v_old_day := old.work_date; end if;
  elsif tg_table_name = 'permission_requests' then
    if tg_op <> 'DELETE' then v_new_emp := new.employee_id; v_new_day := new.permission_date; end if;
    if tg_op <> 'INSERT' then v_old_emp := old.employee_id; v_old_day := old.permission_date; end if;
  elsif tg_table_name = 'attendance_absence_reviews' then
    if tg_op <> 'DELETE' then v_new_emp := new.employee_id; v_new_day := new.absence_date; end if;
    if tg_op <> 'INSERT' then v_old_emp := old.employee_id; v_old_day := old.absence_date; end if;
  end if;
  if v_new_emp is not null then
    perform public.refresh_salary_record(v_new_emp, v_new_day, false);
  end if;
  if v_old_emp is not null and (v_old_emp, date_trunc('month', v_old_day)) is distinct from (v_new_emp, date_trunc('month', v_new_day)) then
    perform public.refresh_salary_record(v_old_emp, v_old_day, false);
  end if;
  return null;
end;
$$;
create trigger trg_attendance_salary after insert or update or delete on public.attendance
  for each row execute function public.salary_refresh_from_row();
create trigger trg_permission_salary after insert or update or delete on public.permission_requests
  for each row execute function public.salary_refresh_from_row();
create trigger trg_absence_review_salary after insert or update or delete on public.attendance_absence_reviews
  for each row execute function public.salary_refresh_from_row();

create or replace function public.salary_refresh_for_holiday()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select s.employee_id from public.salary_calculations s
    where s.salary_month = date_trunc('month', coalesce(new.holiday_date, old.holiday_date))::date
  loop
    perform public.refresh_salary_record(r.employee_id, coalesce(new.holiday_date, old.holiday_date), false);
  end loop;
  return null;
end;
$$;
create trigger trg_company_holidays_salary after insert or update on public.company_holidays
  for each row execute function public.salary_refresh_for_holiday();

-- Salary set/changed → current month's record created/updated at once, and
-- every other UNPAID month of that employee recalculated. Joining date
-- changed → that employee's unpaid months recalculated.
create or replace function public.salary_refresh_for_employee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp uuid;
  r     record;
begin
  if tg_table_name = 'employee_salary_details' then
    v_emp := new.employee_id;
    perform public.refresh_salary_record(v_emp, public.org_today(), true);
  else
    v_emp := new.id; -- profiles
  end if;
  for r in select s.salary_month from public.salary_calculations s where s.employee_id = v_emp and s.payment_status = 'unpaid'
  loop
    perform public.refresh_salary_record(v_emp, r.salary_month, false);
  end loop;
  return null;
end;
$$;
create trigger trg_salary_details_refresh after insert or update on public.employee_salary_details
  for each row execute function public.salary_refresh_for_employee();
create trigger trg_profiles_salary_refresh after update of joining_date on public.profiles
  for each row when (old.joining_date is distinct from new.joining_date)
  execute function public.salary_refresh_for_employee();

-- ---------------------------------------------------------------------------
-- Payments & corrections (Management only)
-- ---------------------------------------------------------------------------
create or replace function public.mark_salary_paid(
  p_record uuid, p_amount numeric, p_paid_on date, p_method public.payment_method, p_reference text, p_remarks text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r    public.salary_calculations;
  v_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into r from public.salary_calculations where id = p_record for update;
  if r.id is null then
    raise exception 'Salary record not found' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter the amount paid' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > public.org_today() then
    raise exception 'The payment date cannot be in the future' using errcode = '22023';
  end if;
  if r.payment_status = 'unpaid' then
    perform public.refresh_salary_record(r.employee_id, r.salary_month, false); -- final figures at payment time
  end if;

  insert into public.salary_payments (salary_record_id, employee_id, salary_month, amount, paid_on, payment_method, reference, remarks, recorded_by)
  values (r.id, r.employee_id, r.salary_month, round(p_amount, 2), p_paid_on, p_method,
          nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_remarks, '')), ''), auth.uid())
  returning id into v_id;

  update public.salary_calculations s set
    payment_status = 'paid',
    paid_amount = (select sum(p.amount) from public.salary_payments p where p.salary_record_id = s.id and p.status = 'recorded'),
    paid_on = p_paid_on, paid_by = auth.uid(), paid_at = now()
  where s.id = r.id;
  return v_id;
end;
$$;
revoke all on function public.mark_salary_paid(uuid, numeric, date, public.payment_method, text, text) from public, anon;
grant execute on function public.mark_salary_paid(uuid, numeric, date, public.payment_method, text, text) to authenticated;

create or replace function public.void_salary_payment(p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.salary_payments;
  v_left numeric;
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if coalesce(char_length(trim(p_reason)), 0) < 3 then
    raise exception 'Give a reason for voiding this payment' using errcode = '22023';
  end if;
  select * into p from public.salary_payments where id = p_payment for update;
  if p.id is null or p.status <> 'recorded' then
    raise exception 'Payment not found or already voided' using errcode = 'P0002';
  end if;
  update public.salary_payments set status = 'voided', voided_by = auth.uid(), voided_at = now(), void_reason = trim(p_reason)
  where id = p.id;

  select sum(x.amount) into v_left from public.salary_payments x where x.salary_record_id = p.salary_record_id and x.status = 'recorded';
  if v_left is null then
    update public.salary_calculations set payment_status = 'unpaid', paid_amount = null, paid_on = null, paid_by = null, paid_at = null
    where id = p.salary_record_id;
    perform public.refresh_salary_record(p.employee_id, p.salary_month, false);
  else
    update public.salary_calculations set paid_amount = v_left,
      paid_on = (select max(x.paid_on) from public.salary_payments x where x.salary_record_id = p.salary_record_id and x.status = 'recorded')
    where id = p.salary_record_id;
  end if;
end;
$$;
revoke all on function public.void_salary_payment(uuid, text) from public, anon;
grant execute on function public.void_salary_payment(uuid, text) to authenticated;

-- Apply the latest calculation to a PAID month (keeps payments; records why).
create or replace function public.apply_salary_correction(p_record uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.salary_calculations;
  c record;
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if coalesce(char_length(trim(p_reason)), 0) < 3 then
    raise exception 'Give a reason for the correction' using errcode = '22023';
  end if;
  select * into r from public.salary_calculations where id = p_record for update;
  if r.id is null then
    raise exception 'Salary record not found' using errcode = 'P0002';
  end if;
  if r.payment_status <> 'paid' then
    raise exception 'Unpaid months update automatically – no correction needed' using errcode = '22023';
  end if;
  select * into c from public.salary_compute(r.employee_id, r.salary_month);
  if not c.has_salary then
    raise exception 'No salary in force for this month' using errcode = '22023';
  end if;

  insert into public.salary_corrections (salary_record_id, old_values, new_values, reason, corrected_by)
  values (r.id,
    jsonb_build_object('monthly_salary', r.monthly_salary, 'leave_days', r.leave_days, 'total_deduction', r.total_deduction, 'net_salary', r.net_salary),
    jsonb_build_object('monthly_salary', c.monthly_salary, 'leave_days', c.leave_days, 'total_deduction', c.total_deduction, 'net_salary', c.net_salary),
    trim(p_reason), auth.uid());

  update public.salary_calculations s set
    monthly_salary = c.monthly_salary, working_days_per_month = c.working_days_per_month, daily_salary = c.daily_salary,
    leave_days = c.leave_days, total_deduction = c.total_deduction, net_salary = c.net_salary,
    permission_ids = c.permission_ids, month_days = c.month_days, attendance_days = c.attendance_days,
    weekly_holidays = c.weekly_holidays, company_holidays = c.company_holidays,
    before_joining_days = c.before_joining_days, review_days = c.review_days,
    unpaid_leave_days = c.unpaid_leave_days, permission_leave_days = c.permission_leave_days,
    calculated_by = auth.uid(), last_calculated_at = now(), recalculated_net = null, recalculated_at = null
  where s.id = r.id;
end;
$$;
revoke all on function public.apply_salary_correction(uuid, text) from public, anon;
grant execute on function public.apply_salary_correction(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Possible company holidays: past working days on which NO employee recorded
-- attendance and no decision exists yet (flag only – never deducts).
-- ---------------------------------------------------------------------------
create or replace function public.possible_company_holidays(p_from date, p_to date)
returns table (day date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then
    raise exception 'Choose a range of up to 100 days' using errcode = '22023';
  end if;
  return query
  select g.d::date
  from generate_series(p_from, least(p_to, public.org_today() - 1), interval '1 day') g(d)
  where extract(isodow from g.d)::smallint = any ((select s.working_days from public.org_settings s limit 1))
    and not exists (select 1 from public.company_holidays ch where ch.holiday_date = g.d::date and ch.status in ('holiday', 'dismissed'))
    and not exists (select 1 from public.attendance a where a.work_date = g.d::date and a.check_in_at is not null)
    and exists (
      select 1 from public.profiles p
      where p.role = 'employee' and p.status = 'active'
        and (p.joining_date is null or p.joining_date <= g.d::date)
        and exists (select 1 from public.employee_salary_history h where h.employee_id = p.id and h.salary_effective_date <= g.d::date))
  order by 1;
end;
$$;
revoke all on function public.possible_company_holidays(date, date) from public, anon;
grant execute on function public.possible_company_holidays(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Scheduler: monthly records (hourly – the 1st is picked up within the hour)
-- and daily payment reminders for months that have ended.
-- ---------------------------------------------------------------------------
create or replace function public.generate_monthly_salary_records()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', public.org_today())::date;
  v_last  date := (date_trunc('month', public.org_today()) + interval '1 month - 1 day')::date;
  r       record;
  v_n     integer := 0;
begin
  for r in
    select p.id from public.profiles p
    where p.role = 'employee' and p.status = 'active'
      and exists (select 1 from public.employee_salary_history h where h.employee_id = p.id and h.salary_effective_date <= v_last)
  loop
    if public.refresh_salary_record(r.id, v_month, true) is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  -- finalise the figures of the month that just ended (unpaid only)
  for r in
    select s.employee_id, s.salary_month from public.salary_calculations s
    where s.payment_status = 'unpaid' and s.salary_month < v_month
  loop
    perform public.refresh_salary_record(r.employee_id, r.salary_month, false);
  end loop;
  return v_n;
end;
$$;
revoke all on function public.generate_monthly_salary_records() from public, anon, authenticated;

create or replace function public.send_salary_payment_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s       public.org_settings;
  v_today date := public.org_today();
  r       record;
  v_n     integer := 0;
begin
  select * into s from public.org_settings limit 1;
  if (now() at time zone s.timezone)::time < s.salary_reminder_time then
    return 0;
  end if;
  for r in
    select sc.id, sc.employee_id, sc.salary_month
    from public.salary_calculations sc
    where sc.payment_status = 'unpaid' and sc.salary_month < date_trunc('month', v_today)::date
    order by sc.salary_month, sc.employee_id
  loop
    perform public.refresh_salary_record(r.employee_id, r.salary_month, false);
    if public.emit_notification_event(
      'salary.payment_reminder',
      'salary_reminder:' || r.id || ':' || v_today,
      'salary', null,
      'MG-OCC – SALARY PAYMENT REMINDER',
      (select 'Monthly Salary Payment Reminder' || E'\n\n' ||
              'Employee: ' || p.full_name || E'\n' ||
              'Company: ' || coalesce(p.company_name, '—') || E'\n' ||
              'Salary Month: ' || to_char(sc.salary_month, 'FMMonth YYYY') || E'\n' ||
              'Final Payable Salary: ₹' || to_char(sc.net_salary, 'FM99,99,99,990.00') || E'\n' ||
              'Payment Status: Unpaid' || E'\n\n' ||
              'Action Required: Update salary payment status.'
         from public.salary_calculations sc join public.profiles p on p.id = sc.employee_id
        where sc.id = r.id),
      '/salary/' || r.employee_id || '?month=' || to_char(r.salary_month, 'YYYY-MM'),
      jsonb_build_object('subject_profile_id', r.employee_id)
    ) is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.send_salary_payment_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'mgocc-salary-records') then
      perform cron.schedule('mgocc-salary-records', '7 * * * *', 'select public.generate_monthly_salary_records();');
    end if;
    if not exists (select 1 from cron.job where jobname = 'mgocc-salary-reminders') then
      perform cron.schedule('mgocc-salary-reminders', '*/30 * * * *', 'select public.send_salary_payment_reminders();');
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Attendance: no missing-attendance alerts or exceptions on company holidays
-- (weekly holidays were already skipped). Same definitions as before plus the
-- holiday check.
-- ---------------------------------------------------------------------------
create or replace function public.check_missing_attendance()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s            public.org_settings;
  v_local      timestamp;
  v_today      date;
  v_now_t      time;
  v_emp        record;
  v_att        public.attendance;
  v_alerts     integer := 0;
  v_sent       integer;
  v_last       timestamptz;
  c_max_alerts constant integer := 3;  -- first alert + 2 reminders per day
begin
  select * into s from public.org_settings limit 1;
  v_local := now() at time zone s.timezone;
  v_today := v_local::date;
  v_now_t := v_local::time;

  -- Close out previous days that were never completed.
  update public.attendance
     set status = 'pending_verification'
   where work_date < v_today and status = 'in_progress';

  -- Weekly holidays (Sunday) and confirmed company holidays: attendance not required.
  if not (extract(isodow from v_today)::smallint = any(s.working_days))
     or exists (select 1 from public.company_holidays ch where ch.holiday_date = v_today and ch.status = 'holiday') then
    return 0;
  end if;

  for v_emp in
    select id, full_name from public.profiles where role = 'employee' and status = 'active'
  loop
    v_att := null;
    select * into v_att from public.attendance where employee_id = v_emp.id and work_date = v_today;

    -- 1) Check-in not recorded by the alert time
    if v_now_t >= s.check_in_alert_time and (v_att.id is null or v_att.check_in_at is null) then
      select count(*), max(created_at) into v_sent, v_last
      from public.notification_events
      where dedupe_key like 'missing_check_in:' || v_emp.id || ':' || v_today || ':%';

      if v_sent < c_max_alerts
         and (v_last is null or now() - v_last >= make_interval(mins => s.reminder_interval_minutes)) then
        if public.emit_notification_event(
          'attendance.missing_check_in',
          'missing_check_in:' || v_emp.id || ':' || v_today || ':' || v_sent,
          'attendance', null,
          'MG-OCC – ATTENDANCE ALERT',
          'Employee: ' || v_emp.full_name || E'\n' ||
          'Date: ' || to_char(v_today, 'DD-Mon-YYYY') || E'\n' ||
          'Alert: Check-in Not Recorded' || case when v_sent > 0 then ' (reminder ' || v_sent || ')' else '' end || E'\n' ||
          'Expected Check-in: ' || to_char(s.expected_check_in, 'HH12:MI AM') || E'\n' ||
          'Alert Generated: ' || to_char(v_now_t, 'HH12:MI AM') || E'\n' ||
          'Status: Attendance Pending',
          '/attendance?view=daily&date=' || v_today,
          jsonb_build_object('subject_profile_id', v_emp.id)
        ) is not null then
          v_alerts := v_alerts + 1;
        end if;
      end if;
    end if;

    -- 2) Still on lunch long after the expected lunch-in time (one alert)
    if v_att.lunch_out_at is not null and v_att.lunch_in_at is null and v_att.check_out_at is null
       and v_now_t >= s.expected_lunch_in + make_interval(mins => s.reminder_interval_minutes) then
      if public.emit_notification_event(
        'attendance.missing_lunch_in',
        'missing_lunch_in:' || v_emp.id || ':' || v_today,
        'attendance', null,
        'MG-OCC – ATTENDANCE ALERT',
        'Employee: ' || v_emp.full_name || E'\n' ||
        'Date: ' || to_char(v_today, 'DD-Mon-YYYY') || E'\n' ||
        'Alert: Lunch In Not Recorded' || E'\n' ||
        'Expected Lunch In: ' || to_char(s.expected_lunch_in, 'HH12:MI AM') || E'\n' ||
        'Status: Incomplete Attendance Sequence',
        '/attendance/' || v_att.id,
        jsonb_build_object('subject_profile_id', v_emp.id, 'attendance_id', v_att.id)
      ) is not null then
        v_alerts := v_alerts + 1;
      end if;
    end if;

    -- 3) Checked in but no check-out by the end-of-day reminder time (one alert)
    if v_att.check_in_at is not null and v_att.check_out_at is null and v_now_t >= s.attendance_reminder_time then
      if public.emit_notification_event(
        'attendance.missing_check_out',
        'missing_check_out:' || v_emp.id || ':' || v_today,
        'attendance', null,
        'MG-OCC – ATTENDANCE ALERT',
        'Employee: ' || v_emp.full_name || E'\n' ||
        'Date: ' || to_char(v_today, 'DD-Mon-YYYY') || E'\n' ||
        'Alert: Check-out Not Recorded' || E'\n' ||
        'Expected Check-out: ' || to_char(s.expected_check_out, 'HH12:MI AM') || E'\n' ||
        'Alert Generated: ' || to_char(v_now_t, 'HH12:MI AM') || E'\n' ||
        'Status: Pending Verification',
        '/attendance/' || v_att.id,
        jsonb_build_object('subject_profile_id', v_emp.id, 'attendance_id', v_att.id)
      ) is not null then
        v_alerts := v_alerts + 1;
      end if;
    end if;
  end loop;

  return v_alerts;
end;
$$;
revoke all on function public.check_missing_attendance() from public, anon, authenticated;

create or replace view public.attendance_exceptions
with (security_invoker = true)
as
select
  p.id as employee_id,
  p.full_name,
  d.work_date,
  a.id as attendance_id,
  a.check_in_at, a.lunch_out_at, a.lunch_in_at, a.check_out_at,
  case
    when a.id is null or a.check_in_at is null then 'check_in_not_recorded'
    when a.lunch_out_at is not null and a.lunch_in_at is null and a.check_out_at is null then 'lunch_in_not_recorded'
    when a.check_out_at is null and a.status = 'pending_verification' then 'check_out_not_recorded'
    when a.status = 'exception' then 'flagged_by_management'
  end as exception_type,
  coalesce(a.status::text, 'not_recorded') as status
from public.profiles p
cross join lateral (
  select generate_series(public.org_today() - 13, public.org_today(), interval '1 day')::date as work_date
) d
left join public.attendance a on a.employee_id = p.id and a.work_date = d.work_date
where p.role = 'employee' and p.status = 'active'
  and extract(isodow from d.work_date)::smallint = any((select working_days from public.org_settings limit 1)::smallint[])
  and not exists (select 1 from public.company_holidays ch where ch.holiday_date = d.work_date and ch.status = 'holiday')
  and (
    (d.work_date < public.org_today() and (a.id is null or a.check_in_at is null or a.status in ('pending_verification', 'exception')))
    or (d.work_date = public.org_today()
        and (now() at time zone (select timezone from public.org_settings limit 1))::time
            >= (select check_in_alert_time from public.org_settings limit 1)
        and (a.id is null or a.check_in_at is null))
    or (d.work_date = public.org_today() and a.lunch_out_at is not null and a.lunch_in_at is null and a.check_out_at is null
        and (now() at time zone (select timezone from public.org_settings limit 1))::time
            >= (select expected_lunch_in from public.org_settings limit 1) + interval '1 hour')
  );

-- Records for the current month for everyone whose salary is already set.
select public.generate_monthly_salary_records();
