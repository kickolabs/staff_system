-- =============================================================================
-- MG-OCC · Migration 18 · Reminder management (Enhancement D)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Task deadline = due date + due time (default 18:30, configurable)
-- ---------------------------------------------------------------------------
alter table public.tasks add column if not exists due_time time;
alter table public.tasks add constraint tasks_due_time_needs_date check (due_time is null or due_date is not null);

alter table public.org_settings
  add column if not exists default_task_due_time time not null default '18:30',
  add column if not exists task_reminder_interval_hours integer not null default 24
    check (task_reminder_interval_hours between 1 and 168),
  add column if not exists task_due_soon_hours integer not null default 24
    check (task_due_soon_hours between 0 and 168);   -- 0 = no "due soon" reminder

/** The exact deadline instant of a task in the organisation timezone. */
create or replace function public.task_deadline(p_due_date date, p_due_time time)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_due_date is null then null else
    (p_due_date + coalesce(p_due_time, s.default_task_due_time)) at time zone s.timezone end
  from public.org_settings s limit 1;
$$;
grant execute on function public.task_deadline(date, time) to authenticated;

-- One row per reminder actually sent (history + duplicate prevention).
create table public.task_reminders (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  kind        text not null check (kind in ('due_soon', 'overdue', 'blocked')),
  deadline_at timestamptz not null,
  slot        integer not null default 0,           -- reminder interval number after the deadline
  task_status public.task_status not null,
  recipients  uuid[] not null default '{}',
  sent_at     timestamptz not null default now(),
  unique (task_id, kind, deadline_at, slot)
);
create index idx_task_reminders_task on public.task_reminders (task_id, sent_at desc);

alter table public.task_reminders enable row level security;
create policy task_reminders_select on public.task_reminders for select to authenticated
  using (public.can_view_task(task_id));
revoke all on public.task_reminders from anon;

/**
 * Task deadline reminders – run every 15 minutes by pg_cron.
 *  • due soon : once, to the employee, N hours before the deadline (optional)
 *  • overdue  : at the deadline and then once per interval (default daily),
 *               to the employee AND Management, until the task is Completed
 *  • blocked  : past-deadline Blocked tasks are reported to Management only
 * Completed tasks never get reminders. The unique key on task_reminders
 * makes every reminder fire at most once per interval, even if the job
 * runs repeatedly. Changing the deadline starts a new reminder series.
 */
create or replace function public.check_task_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s         public.org_settings;
  t         record;
  v_now     timestamptz := now();
  v_dl      timestamptz;
  v_slot    integer;
  v_kind    text;
  v_rid     uuid;
  v_details text;
  v_late    text;
  n         integer := 0;
begin
  select * into s from public.org_settings limit 1;

  for t in
    select tk.id, tk.title, tk.status, tk.due_date, tk.due_time, tk.assigned_to, tk.customer_name,
           p.full_name as employee, p.role as employee_role, p.status as employee_status
    from public.tasks tk
    join public.profiles p on p.id = tk.assigned_to
    where tk.status <> 'completed' and tk.due_date is not null and tk.due_date >= public.org_today() - 365
  loop
    v_dl := public.task_deadline(t.due_date, t.due_time);
    v_details :=
      'Task: ' || t.title || E'\n' ||
      'Assigned Employee: ' || t.employee || E'\n' ||
      'Due Date: ' || to_char(t.due_date, 'DD-Mon-YYYY') || E'\n' ||
      'Due Time: ' || to_char(coalesce(t.due_time, s.default_task_due_time), 'HH12:MI AM') || E'\n' ||
      'Current Status: ' || initcap(replace(t.status::text, '_', ' '));

    -- ---------------------------------------------------- due soon (once)
    if v_now < v_dl and s.task_due_soon_hours > 0 and t.status <> 'blocked'
       and v_now >= v_dl - make_interval(hours => s.task_due_soon_hours)
       and t.employee_status = 'active' and t.employee_role = 'employee' then
      insert into public.task_reminders (task_id, kind, deadline_at, slot, task_status, recipients)
      values (t.id, 'due_soon', v_dl, 0, t.status, array[t.assigned_to])
      on conflict do nothing returning id into v_rid;
      if v_rid is not null then
        perform public.emit_notification_event(
          'task.reminder_due_soon', 'task_reminder:' || v_rid, 'reminder', null,
          'Task due soon: ' || t.title,
          'Your task is due on ' || to_char(t.due_date, 'DD-Mon-YYYY') || ' at ' ||
            to_char(coalesce(t.due_time, s.default_task_due_time), 'HH12:MI AM') || '.' || E'\n' || v_details,
          '/tasks/' || t.id, jsonb_build_object('task_id', t.id), array[t.assigned_to]);
        n := n + 1;
      end if;
    end if;

    -- ---------------------------------------- overdue / blocked (repeating)
    if v_now >= v_dl then
      v_slot := floor(extract(epoch from (v_now - v_dl)) / (s.task_reminder_interval_hours * 3600))::integer;
      v_kind := case when t.status = 'blocked' then 'blocked' else 'overdue' end;
      v_late := case when v_now - v_dl < interval '1 day' then 'today'
                     else (extract(day from (v_now - v_dl)))::integer || ' day(s)' end;
      insert into public.task_reminders (task_id, kind, deadline_at, slot, task_status, recipients)
      values (t.id, v_kind, v_dl, v_slot, t.status,
              case when v_kind = 'overdue' and t.employee_role = 'employee' and t.employee_status = 'active'
                   then array[t.assigned_to] else '{}'::uuid[] end)
      on conflict do nothing returning id into v_rid;

      if v_rid is not null then
        if v_kind = 'overdue' and t.employee_role = 'employee' and t.employee_status = 'active' then
          perform public.emit_notification_event(
            'task.reminder_overdue', 'task_reminder:' || v_rid || ':employee', 'reminder', null,
            'MG-OCC – TASK REMINDER',
            'Your task is still pending. Kindly make sure to complete it.' || E'\n' || v_details,
            '/tasks/' || t.id, jsonb_build_object('task_id', t.id), array[t.assigned_to]);
        end if;
        perform public.emit_notification_event(
          case when v_kind = 'blocked' then 'task.reminder_blocked' else 'task.reminder_overdue_admin' end,
          'task_reminder:' || v_rid || ':management', 'reminder', null,
          case when v_kind = 'blocked' then 'MG-OCC – BLOCKED TASK PAST DEADLINE' else 'MG-OCC – OVERDUE TASK' end,
          case when v_kind = 'blocked'
               then 'This task is Blocked and its deadline has passed (' || v_late || ').'
               else 'Not completed by the deadline (overdue ' || v_late || ').' end || E'\n' || v_details,
          '/tasks/' || t.id, jsonb_build_object('task_id', t.id), null);
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.check_task_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- General reminders (bills, meetings, events, follow-ups, company activities)
-- ---------------------------------------------------------------------------
create type public.reminder_category as enum (
  'bill_payment', 'meeting', 'employee_event', 'customer_follow_up', 'b2b_follow_up', 'company_activity', 'other'
);
create type public.reminder_frequency as enum ('once', 'daily', 'weekly', 'monthly', 'custom');
create type public.reminder_status as enum ('active', 'completed', 'disabled');

create table public.reminders (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null check (char_length(title) between 3 and 200),
  category             public.reminder_category not null default 'other',
  notes                text check (notes is null or char_length(notes) <= 2000),
  link                 text check (link is null or (link ~ '^/[A-Za-z0-9/_\-?=&.%]*$' and char_length(link) <= 300)),
  start_date           date not null,
  remind_time          time not null default '09:00',
  frequency            public.reminder_frequency not null default 'once',
  custom_interval_days integer check (custom_interval_days is null or custom_interval_days between 1 and 365),
  notify_management    boolean not null default true,
  next_occurrence      integer not null default 0,   -- index of the next occurrence to send
  next_run_at          timestamptz,
  last_sent_at         timestamptz,
  status               public.reminder_status not null default 'active',
  completed_at         timestamptz,
  completed_by         uuid references public.profiles(id) on delete set null,
  created_by           uuid not null references public.profiles(id) on delete restrict,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint reminders_custom_interval check (frequency <> 'custom' or custom_interval_days is not null)
);
create index idx_reminders_due on public.reminders (next_run_at) where status = 'active';

create table public.reminder_recipients (
  reminder_id uuid not null references public.reminders(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (reminder_id, profile_id)
);
create index idx_reminder_recipients_profile on public.reminder_recipients (profile_id);

create table public.reminder_logs (
  id            uuid primary key default gen_random_uuid(),
  reminder_id   uuid not null references public.reminders(id) on delete cascade,
  occurrence    integer not null,
  scheduled_for timestamptz not null,
  recipients    uuid[] not null default '{}',
  sent_at       timestamptz not null default now(),
  unique (reminder_id, occurrence)
);
create index idx_reminder_logs_reminder on public.reminder_logs (reminder_id, sent_at desc);

create trigger trg_reminders_updated before update on public.reminders
  for each row execute function public.set_updated_at();
create trigger trg_reminders_audit after insert or update or delete on public.reminders
  for each row execute function public.write_audit_log();

/** Instant of occurrence n of a reminder (organisation timezone). */
create or replace function public.reminder_occurrence_at(
  p_start date, p_time time, p_freq public.reminder_frequency, p_custom integer, p_n integer
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select (
    case p_freq
      when 'once'    then p_start
      when 'daily'   then p_start + p_n
      when 'weekly'  then p_start + 7 * p_n
      when 'monthly' then (p_start + make_interval(months => p_n))::date   -- from the anchor: 31 Jan → 28 Feb → 31 Mar
      when 'custom'  then p_start + coalesce(p_custom, 1) * p_n
    end + p_time
  ) at time zone (select timezone from public.org_settings limit 1);
$$;

/** Keeps next_run_at in step with the schedule; editing it restarts the series. */
create or replace function public.schedule_reminder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    new.next_occurrence := 0;
  elsif (new.start_date, new.remind_time, new.frequency, new.custom_interval_days)
        is distinct from (old.start_date, old.remind_time, old.frequency, old.custom_interval_days)
        or (new.status = 'active' and old.status <> 'active') then
    new.next_occurrence := 0;
  end if;

  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    new.completed_at := now();
    new.completed_by := coalesce(auth.uid(), new.completed_by);
  elsif new.status <> 'completed' then
    new.completed_at := null;
    new.completed_by := null;
  end if;

  if new.status <> 'active' or (new.frequency = 'once' and new.next_occurrence > 0) then
    new.next_run_at := null;
  else
    -- Never schedule into the past on (re)activation: skip occurrences already gone,
    -- except a brand-new one-time reminder, which fires once immediately if overdue.
    if new.frequency <> 'once' then
      while public.reminder_occurrence_at(new.start_date, new.remind_time, new.frequency, new.custom_interval_days, new.next_occurrence) < now() - interval '1 minute'
            and new.next_occurrence < 100000 loop
        new.next_occurrence := new.next_occurrence + 1;
      end loop;
    end if;
    new.next_run_at := public.reminder_occurrence_at(new.start_date, new.remind_time, new.frequency, new.custom_interval_days, new.next_occurrence);
  end if;
  return new;
end;
$$;
create trigger trg_reminders_schedule before insert or update of start_date, remind_time, frequency, custom_interval_days, status
  on public.reminders for each row execute function public.schedule_reminder();

create or replace function public.can_view_reminder(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.reminder_recipients rr where rr.reminder_id = p_id and rr.profile_id = auth.uid()
  ));
$$;
grant execute on function public.can_view_reminder(uuid) to authenticated;

/** Sends due reminders – run every 5 minutes by pg_cron. */
create or replace function public.process_due_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       public.reminders;
  v_to    uuid[];
  v_log   uuid;
  v_next  integer;
  v_freq  text;
  n       integer := 0;
begin
  for r in
    select * from public.reminders where status = 'active' and next_run_at is not null and next_run_at <= now()
    order by next_run_at for update skip locked
  loop
    select array_agg(distinct x) into v_to from (
      select rr.profile_id as x from public.reminder_recipients rr
      join public.profiles p on p.id = rr.profile_id and p.status = 'active'
      where rr.reminder_id = r.id
      union
      select p.id from public.profiles p where r.notify_management and p.role = 'super_admin' and p.status = 'active'
    ) t;

    insert into public.reminder_logs (reminder_id, occurrence, scheduled_for, recipients)
    values (r.id, r.next_occurrence, r.next_run_at, coalesce(v_to, '{}'))
    on conflict do nothing returning id into v_log;

    if v_log is not null and v_to is not null then
      v_freq := case r.frequency when 'once' then 'One-time' when 'custom' then 'Every ' || r.custom_interval_days || ' day(s)' else initcap(r.frequency::text) end;
      perform public.emit_notification_event(
        'reminder.due', 'reminder:' || r.id || ':' || r.next_occurrence, 'reminder', null,
        'Reminder: ' || r.title,
        coalesce(r.notes || E'\n', '') ||
        'Category: ' || initcap(replace(r.category::text, '_', ' ')) || E'\n' ||
        'Due: ' || to_char(r.next_run_at at time zone (select timezone from public.org_settings limit 1), 'DD-Mon-YYYY HH12:MI AM') || E'\n' ||
        'Repeats: ' || v_freq,
        coalesce(r.link, '/reminders/' || r.id), '{}'::jsonb, v_to);
      n := n + 1;
    end if;

    -- Advance (skip any occurrences missed while the job was not running).
    if r.frequency = 'once' then
      update public.reminders set next_occurrence = 1, next_run_at = null, last_sent_at = now() where id = r.id;
    else
      v_next := r.next_occurrence + 1;
      while public.reminder_occurrence_at(r.start_date, r.remind_time, r.frequency, r.custom_interval_days, v_next) <= now() loop
        v_next := v_next + 1;
      end loop;
      update public.reminders
         set next_occurrence = v_next,
             next_run_at = public.reminder_occurrence_at(r.start_date, r.remind_time, r.frequency, r.custom_interval_days, v_next),
             last_sent_at = now()
       where id = r.id;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.process_due_reminders() from public, anon, authenticated;

/** Recipients (or Management) mark a reminder done – stops all further reminders. */
create or replace function public.complete_reminder(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.can_view_reminder(p_id) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.reminders set status = 'completed' where id = p_id and status <> 'completed';
end;
$$;
revoke all on function public.complete_reminder(uuid) from public, anon;
grant execute on function public.complete_reminder(uuid) to authenticated;

alter table public.reminders enable row level security;
alter table public.reminder_recipients enable row level security;
alter table public.reminder_logs enable row level security;

create policy reminders_select on public.reminders for select to authenticated
  using ((select public.is_super_admin()) or public.can_view_reminder(id));
create policy reminders_admin on public.reminders for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy reminder_recipients_select on public.reminder_recipients for select to authenticated
  using ((select public.is_super_admin()) or profile_id = (select auth.uid()));
create policy reminder_recipients_admin on public.reminder_recipients for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy reminder_logs_select on public.reminder_logs for select to authenticated
  using (public.can_view_reminder(reminder_id));
revoke all on public.reminders, public.reminder_recipients, public.reminder_logs from anon;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'mgocc-task-reminders') then
      perform cron.schedule('mgocc-task-reminders', '*/15 * * * *', 'select public.check_task_reminders();');
    end if;
    if not exists (select 1 from cron.job where jobname = 'mgocc-reminders') then
      perform cron.schedule('mgocc-reminders', '*/5 * * * *', 'select public.process_due_reminders();');
    end if;
  end if;
end;
$$;
