-- =============================================================================
-- MG-OCC · Migration 20 · Task completion timeline & performance (Enhancement F)
-- Task statuses are unchanged (Pending, In Progress, Bidding, Completed, Blocked).
-- Performance result is DERIVED from timestamps:
--   completed ≤ deadline → timely · completed > deadline → late
--   not completed: Blocked → blocked · deadline passed → overdue · else pending
-- (A completed task without any deadline cannot be late → timely.)
-- =============================================================================

alter table public.tasks add column if not exists assigned_at timestamptz;
update public.tasks set assigned_at = created_at where assigned_at is null;
alter table public.tasks alter column assigned_at set default now();
alter table public.tasks alter column assigned_at set not null;

-- ---------------------------------------------------------------------------
-- Field rules (replaces the Phase-1 guard): completion and assignment times are
-- ALWAYS the database clock for app users – they cannot be typed in.
-- ---------------------------------------------------------------------------
create or replace function public.guard_task_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin   boolean := auth.uid() is null or public.is_super_admin();
  v_service boolean := auth.uid() is null;   -- trusted server-side maintenance only
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    if not v_admin and new.assigned_to <> auth.uid() then
      raise exception 'Employees can only create tasks assigned to themselves' using errcode = '42501';
    end if;
    if not exists (select 1 from public.profiles where id = new.assigned_to and status = 'active') then
      raise exception 'Tasks can only be assigned to active staff' using errcode = '23503';
    end if;
    if not v_service or new.assigned_at is null then
      new.assigned_at := now();
    end if;
  else
    if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'Task creator and creation date cannot be changed' using errcode = '42501';
    end if;
    if not v_admin and new.assigned_to is distinct from old.assigned_to then
      raise exception 'Only Management can reassign tasks' using errcode = '42501';
    end if;
    if new.assigned_to is distinct from old.assigned_to
       and not exists (select 1 from public.profiles where id = new.assigned_to and status = 'active') then
      raise exception 'Tasks can only be assigned to active staff' using errcode = '23503';
    end if;
    -- Assignment date: set on (re)assignment, otherwise locked.
    if new.assigned_to is distinct from old.assigned_to then
      new.assigned_at := now();
    elsif not v_service then
      new.assigned_at := old.assigned_at;
    end if;
  end if;

  -- Derived timestamps
  if new.customer_message is not null
     and (tg_op = 'INSERT' or new.customer_message is distinct from old.customer_message) then
    new.customer_message_at := now();
  end if;
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    if not v_service or new.completed_at is null then
      new.completed_at := now();
    end if;
  elsif new.status <> 'completed' then
    new.completed_at := null;
  elsif not v_service then
    new.completed_at := old.completed_at;   -- cannot be edited once recorded
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Completion history: one row per completion, with the deadline AS IT WAS at
-- completion – later deadline edits never rewrite past results.
-- ---------------------------------------------------------------------------
create table public.task_completion_history (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks(id) on delete cascade,
  employee_id  uuid references public.profiles(id) on delete set null,
  assigned_at  timestamptz not null,
  deadline_at  timestamptz,
  completed_at timestamptz not null,
  result       text not null check (result in ('timely', 'late')),
  minutes_late integer not null default 0,
  reopened_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index idx_completion_history_task on public.task_completion_history (task_id, completed_at desc);
create index idx_completion_history_employee on public.task_completion_history (employee_id, completed_at desc);

alter table public.task_completion_history enable row level security;
create policy completion_history_select on public.task_completion_history for select to authenticated
  using (public.can_view_task(task_id));
revoke all on public.task_completion_history from anon;

create or replace function public.completion_result(p_completed timestamptz, p_deadline timestamptz)
returns text
language sql
immutable
as $$
  select case when p_deadline is null or p_completed <= p_deadline then 'timely' else 'late' end;
$$;

create or replace function public.track_task_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dl timestamptz;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    v_dl := public.task_deadline(new.due_date, new.due_time);
    insert into public.task_completion_history (task_id, employee_id, assigned_at, deadline_at, completed_at, result, minutes_late)
    values (new.id, new.assigned_to, new.assigned_at, v_dl, new.completed_at,
            public.completion_result(new.completed_at, v_dl),
            greatest(0, floor(extract(epoch from (new.completed_at - coalesce(v_dl, new.completed_at))) / 60))::integer);
  elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status <> 'completed' then
    update public.task_completion_history set reopened_at = now()
    where task_id = new.id and reopened_at is null;
  elsif tg_op = 'UPDATE' and new.status = 'completed' and new.completed_at is distinct from old.completed_at then
    -- trusted server-side correction of the completion time
    update public.task_completion_history h
       set completed_at = new.completed_at,
           result = public.completion_result(new.completed_at, h.deadline_at),
           minutes_late = greatest(0, floor(extract(epoch from (new.completed_at - coalesce(h.deadline_at, new.completed_at))) / 60))::integer
     where h.task_id = new.id and h.reopened_at is null;
  end if;
  return new;
end;
$$;
create trigger trg_tasks_completion after insert or update on public.tasks
  for each row execute function public.track_task_completion();

-- Backfill history for tasks completed before this feature existed.
insert into public.task_completion_history (task_id, employee_id, assigned_at, deadline_at, completed_at, result, minutes_late)
select t.id, t.assigned_to, t.assigned_at, public.task_deadline(t.due_date, t.due_time), t.completed_at,
       public.completion_result(t.completed_at, public.task_deadline(t.due_date, t.due_time)),
       greatest(0, floor(extract(epoch from (t.completed_at - coalesce(public.task_deadline(t.due_date, t.due_time), t.completed_at))) / 60))::integer
from public.tasks t
where t.status = 'completed' and t.completed_at is not null
  and not exists (select 1 from public.task_completion_history h where h.task_id = t.id);

-- ---------------------------------------------------------------------------
-- Deadline changes in the task activity history (replaces log_task_activity)
-- ---------------------------------------------------------------------------
create or replace function public.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select p.id from public.profiles p where p.id = auth.uid());
begin
  if tg_op = 'INSERT' then
    insert into public.task_activity_logs (task_id, actor_id, action, to_status, details)
    values (new.id, v_actor, 'created', new.status,
            jsonb_build_object('assigned_to', new.assigned_to, 'priority', new.priority));
    if new.customer_message is not null then
      insert into public.task_messages (task_id, author_id, body) values (new.id, v_actor, new.customer_message);
      insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'customer_message_added');
    end if;
    if new.internal_notes is not null then
      insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'internal_notes_added');
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.task_activity_logs (task_id, actor_id, action, from_status, to_status)
    values (new.id, v_actor,
            case when new.status = 'completed' then 'completed' else 'status_changed' end,
            old.status, new.status);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.task_activity_logs (task_id, actor_id, action, details)
    values (new.id, v_actor, 'reassigned', jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
  end if;
  if (new.due_date, new.due_time) is distinct from (old.due_date, old.due_time) then
    insert into public.task_activity_logs (task_id, actor_id, action, details)
    values (new.id, v_actor, 'deadline_changed', jsonb_build_object(
      'from_date', old.due_date, 'from_time', old.due_time, 'to_date', new.due_date, 'to_time', new.due_time,
      'from_deadline', public.task_deadline(old.due_date, old.due_time),
      'to_deadline', public.task_deadline(new.due_date, new.due_time)));
  end if;
  if new.title is distinct from old.title or new.description is distinct from old.description
     or new.priority is distinct from old.priority then
    insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'details_updated');
  end if;
  if new.customer_name is distinct from old.customer_name or new.customer_contact is distinct from old.customer_contact then
    insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'customer_info_updated');
  end if;
  if new.customer_message is distinct from old.customer_message and new.customer_message is not null then
    insert into public.task_messages (task_id, author_id, body) values (new.id, v_actor, new.customer_message);
    insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'customer_message_added');
  end if;
  if new.internal_notes is distinct from old.internal_notes and new.internal_notes is not null then
    insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'internal_notes_added');
  end if;
  if new.submitted_for_review_at is distinct from old.submitted_for_review_at and new.submitted_for_review_at is not null then
    insert into public.task_activity_logs (task_id, actor_id, action) values (new.id, v_actor, 'submitted_for_review');
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Performance view (security_invoker → task RLS applies: employees see own)
-- ---------------------------------------------------------------------------
create or replace view public.task_performance
with (security_invoker = true)
as
select
  t.id, t.title, t.customer_name, t.customer_message, t.customer_message_at, t.internal_notes,
  t.assigned_to, t.created_by, t.priority, t.status, t.due_date, t.due_time,
  t.created_at, t.assigned_at, t.completed_at,
  d.deadline_at,
  h.deadline_at as completion_deadline_at,
  case
    when t.status = 'completed' then coalesce(h.result, public.completion_result(t.completed_at, d.deadline_at))
    when t.status = 'blocked' then 'blocked'
    when d.deadline_at is not null and d.deadline_at < now() then 'overdue'
    else 'pending'
  end as result,
  case
    when t.status = 'completed' then coalesce(h.minutes_late, 0)
    when d.deadline_at is not null and d.deadline_at < now() then floor(extract(epoch from (now() - d.deadline_at)) / 60)::integer
    else 0
  end as minutes_late
from public.tasks t
cross join lateral (select public.task_deadline(t.due_date, t.due_time) as deadline_at) d
left join lateral (
  select ch.deadline_at, ch.result, ch.minutes_late from public.task_completion_history ch
  where ch.task_id = t.id and ch.reopened_at is null
  order by ch.completed_at desc limit 1
) h on true;

grant select on public.task_performance to authenticated;
revoke all on public.task_performance from anon;

/** Counts per employee and result (security invoker: RLS decides scope). */
create or replace function public.task_performance_counts(p_from date default null, p_to date default null)
returns table (assigned_to uuid, result text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.assigned_to, p.result, count(*)::bigint
  from public.task_performance p
  where (p_from is null or p.assigned_at >= (p_from::timestamp at time zone (select timezone from public.org_settings limit 1)))
    and (p_to is null or p.assigned_at < ((p_to + 1)::timestamp at time zone (select timezone from public.org_settings limit 1)))
  group by p.assigned_to, p.result;
$$;
revoke all on function public.task_performance_counts(date, date) from public, anon;
grant execute on function public.task_performance_counts(date, date) to authenticated;
