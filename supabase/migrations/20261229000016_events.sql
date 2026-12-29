-- =============================================================================
-- MG-OCC · Migration 16 · Event management & birthdays (Enhancement B)
-- =============================================================================

-- New notification categories for the enhancement modules.
alter table public.notification_events drop constraint if exists notification_events_category_check;
alter table public.notification_events add constraint notification_events_category_check
  check (category in ('task', 'attendance', 'finance', 'meeting', 'b2b', 'staff', 'announcement', 'system', 'event', 'reminder', 'bill'));

-- ---------------------------------------------------------------------------
-- Date of birth on the EXISTING profile (no separate birthday records)
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists date_of_birth date
  check (date_of_birth is null or (date_of_birth > '1900-01-01' and date_of_birth < current_date));

-- Re-create the profile guard: date of birth is an HR field (Management only).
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
  or new.joining_date  is distinct from old.joining_date
  or new.date_of_birth is distinct from old.date_of_birth then
    raise exception 'Only Management can change these profile fields' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Valid date for a month/day in a given year (29 Feb → 28 Feb in non-leap years).
create or replace function public.safe_date(p_year integer, p_month integer, p_day integer)
returns date
language sql
immutable
as $$
  select make_date(p_year, p_month,
    least(p_day, extract(day from (make_date(p_year, p_month, 1) + interval '1 month - 1 day'))::integer));
$$;

/**
 * Birthdays of active staff for every signed-in staff member.
 * Shares only name, photo and day/month – never the birth year or other
 * profile data (profiles stay private under RLS).
 */
create or replace function public.staff_birthdays()
returns table (profile_id uuid, full_name text, avatar_path text, birth_month integer, birth_day integer, next_birthday date, days_remaining integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.org_today();
begin
  if not public.is_active_user() then
    return;
  end if;
  return query
  with b as (
    select p.id, p.full_name, p.avatar_path,
           extract(month from p.date_of_birth)::integer as m,
           extract(day from p.date_of_birth)::integer as d
    from public.profiles p
    where p.status = 'active' and p.date_of_birth is not null
  ), n as (
    select b.*, public.safe_date(extract(year from v_today)::integer, b.m, b.d) as this_year from b
  )
  select n.id, n.full_name, n.avatar_path, n.m, n.d,
         case when n.this_year >= v_today then n.this_year
              else public.safe_date(extract(year from v_today)::integer + 1, n.m, n.d) end,
         (case when n.this_year >= v_today then n.this_year
               else public.safe_date(extract(year from v_today)::integer + 1, n.m, n.d) end - v_today)::integer
  from n
  order by 7, 2;
end;
$$;
revoke all on function public.staff_birthdays() from public, anon;
grant execute on function public.staff_birthdays() to authenticated;

-- ---------------------------------------------------------------------------
-- Company events
-- ---------------------------------------------------------------------------
create type public.event_category as enum (
  'birthday', 'company_program', 'company_event', 'interview', 'guest_visit', 'business_meeting', 'special_occasion', 'other'
);
create type public.event_status as enum ('scheduled', 'completed', 'cancelled');

create table public.company_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 3 and 200),
  category    public.event_category not null default 'company_event',
  description text check (description is null or char_length(description) <= 5000),
  event_date  date not null,
  start_time  time,
  end_time    time,
  location    text check (location is null or char_length(location) <= 300),
  assigned_to uuid references public.profiles(id) on delete set null,
  audience    public.announcement_audience not null default 'all',   -- all staff | selected participants
  status      public.event_status not null default 'scheduled',
  remarks     text check (remarks is null or char_length(remarks) <= 2000),
  created_by  uuid not null references public.profiles(id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint company_events_time_order check (start_time is null or end_time is null or end_time > start_time),
  constraint company_events_end_needs_start check (end_time is null or start_time is not null)
);
create index idx_company_events_date on public.company_events (event_date, start_time);
create index idx_company_events_assigned on public.company_events (assigned_to);

create table public.event_participants (
  event_id   uuid not null references public.company_events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, profile_id)
);
create index idx_event_participants_profile on public.event_participants (profile_id);

create trigger trg_company_events_updated before update on public.company_events
  for each row execute function public.set_updated_at();
create trigger trg_company_events_audit after insert or update or delete on public.company_events
  for each row execute function public.write_audit_log();

create or replace function public.guard_company_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  elsif new.created_by is distinct from old.created_by then
    raise exception 'Event creator cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_company_events_guard before insert or update on public.company_events
  for each row execute function public.guard_company_event();

create or replace function public.can_view_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.company_events e
    where e.id = p_event_id
      and (e.audience = 'all' or e.assigned_to = auth.uid() or e.created_by = auth.uid()
           or exists (select 1 from public.event_participants ep where ep.event_id = e.id and ep.profile_id = auth.uid()))
  ));
$$;
revoke all on function public.can_view_event(uuid) from public, anon;
grant execute on function public.can_view_event(uuid) to authenticated;

alter table public.company_events enable row level security;
alter table public.event_participants enable row level security;

create policy company_events_select on public.company_events for select to authenticated
  using ((select public.is_super_admin())
         or ((select public.is_active_user()) and (audience = 'all' or assigned_to = (select auth.uid()) or created_by = (select auth.uid())))
         or public.can_view_event(id));
create policy company_events_admin on public.company_events for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy event_participants_select on public.event_participants for select to authenticated
  using (public.can_view_event(event_id));
create policy event_participants_admin on public.event_participants for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

revoke all on public.company_events, public.event_participants from anon;

/**
 * Notifies the people an event is for (all active staff, or the selected
 * participants + assigned employee). Called by the server after the event
 * and its participants are saved. Management only. Idempotent per change.
 */
create or replace function public.notify_company_event(p_event_id uuid, p_kind text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e         public.company_events;
  v_targets uuid[];
  v_title   text;
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_kind not in ('created', 'updated', 'cancelled') then
    raise exception 'Unknown event notification' using errcode = '22023';
  end if;
  select * into e from public.company_events where id = p_event_id;
  if e.id is null then return null; end if;

  if e.audience = 'all' then
    select array_agg(id) into v_targets from public.profiles where status = 'active';
  else
    select array_agg(distinct x) into v_targets from (
      select ep.profile_id as x from public.event_participants ep where ep.event_id = e.id
      union select e.assigned_to where e.assigned_to is not null
    ) t;
  end if;
  if v_targets is null then return null; end if;

  v_title := case p_kind when 'created' then 'New event: ' when 'cancelled' then 'Event cancelled: ' else 'Event updated: ' end || e.title;
  return public.emit_notification_event(
    'event.' || p_kind,
    'company_event:' || e.id || ':' || p_kind || ':' || extract(epoch from e.updated_at),
    'event', (select p.id from public.profiles p where p.id = auth.uid()),
    v_title,
    to_char(e.event_date, 'DD-Mon-YYYY')
      || coalesce(' · ' || to_char(e.start_time, 'HH12:MI AM'), '')
      || coalesce(' – ' || to_char(e.end_time, 'HH12:MI AM'), '')
      || coalesce(E'\nLocation: ' || e.location, ''),
    '/events/' || e.id,
    '{}'::jsonb,
    v_targets
  );
end;
$$;
revoke all on function public.notify_company_event(uuid, text) from public, anon;
grant execute on function public.notify_company_event(uuid, text) to authenticated;

/** Daily birthday greetings to all staff (idempotent: once per person per year). */
create or replace function public.announce_birthdays()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.org_today();
  r       record;
  v_all   uuid[];
  n       integer := 0;
begin
  for r in
    select p.id, p.full_name from public.profiles p
    where p.status = 'active' and p.date_of_birth is not null
      and public.safe_date(extract(year from v_today)::integer,
                           extract(month from p.date_of_birth)::integer,
                           extract(day from p.date_of_birth)::integer) = v_today
  loop
    select array_agg(id) into v_all from public.profiles where status = 'active' and id <> r.id;
    if v_all is not null and public.emit_notification_event(
      'event.birthday',
      'birthday:' || r.id || ':' || extract(year from v_today),
      'event', null,
      'Today is ' || r.full_name || '''s birthday!',
      'Wish ' || r.full_name || ' a happy birthday.',
      '/events',
      jsonb_build_object('subject_profile_id', r.id),
      v_all
    ) is not null then
      n := n + 1;
    end if;
    perform public.emit_notification_event(
      'event.birthday_self',
      'birthday_self:' || r.id || ':' || extract(year from v_today),
      'event', null,
      'Happy birthday, ' || r.full_name || '!',
      'Best wishes from everyone at Maverick Ghouse.',
      '/events',
      jsonb_build_object('subject_profile_id', r.id),
      array[r.id]
    );
  end loop;
  return n;
end;
$$;
revoke all on function public.announce_birthdays() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and not exists (select 1 from cron.job where jobname = 'mgocc-birthdays') then
    perform cron.schedule('mgocc-birthdays', '*/30 * * * *', 'select public.announce_birthdays();');
  end if;
end;
$$;
