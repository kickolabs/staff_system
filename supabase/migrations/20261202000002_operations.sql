-- =============================================================================
-- MG-OCC · Migration 2 · Business modules
-- Tasks · Attendance · Financial records · Meetings · B2B partners · Announcements
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.task_status as enum ('pending', 'in_progress', 'bidding', 'completed', 'blocked');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');

create type public.attendance_event_type as enum ('check_in', 'lunch_out', 'lunch_in', 'check_out');
create type public.attendance_status as enum (
  'in_progress',          -- day started, not yet checked out
  'complete',             -- full sequence recorded
  'pending_verification', -- incomplete / missing events, awaiting Management review
  'verified',             -- reviewed and locked by Management
  'exception'             -- flagged by Management
);

create type public.finance_status as enum ('pending', 'submitted', 'approved', 'rejected');
create type public.payment_method as enum ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other');

create type public.meeting_status as enum ('scheduled', 'in_progress', 'completed', 'cancelled');

create type public.b2b_business_status as enum (
  'new_lead', 'contacted', 'discussion', 'mou_pending', 'mou_in_review', 'active', 'on_hold', 'closed'
);
create type public.mou_status as enum ('not_started', 'draft', 'sent', 'under_review', 'signed', 'expired', 'not_required');

create type public.announcement_status as enum ('draft', 'published', 'archived');
create type public.announcement_audience as enum ('all', 'selected');

-- =============================================================================
-- TASKS
-- =============================================================================
create table public.tasks (
  id                      uuid primary key default gen_random_uuid(),
  title                   text not null check (char_length(title) between 3 and 200),
  description             text check (description is null or char_length(description) <= 10000),
  customer_name           text check (customer_name is null or char_length(customer_name) <= 200),
  customer_contact        text check (customer_contact is null or char_length(customer_contact) <= 300),
  assigned_to             uuid not null references public.profiles(id) on delete restrict,
  created_by              uuid not null references public.profiles(id) on delete restrict,
  priority                public.task_priority not null default 'medium',
  status                  public.task_status not null default 'pending',
  due_date                date,
  customer_message        text check (customer_message is null or char_length(customer_message) <= 20000),
  customer_message_at     timestamptz,
  internal_notes          text check (internal_notes is null or char_length(internal_notes) <= 20000),
  submitted_for_review_at timestamptz,
  completed_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index idx_tasks_assigned_status on public.tasks (assigned_to, status);
create index idx_tasks_created_by on public.tasks (created_by);
create index idx_tasks_status_created on public.tasks (status, created_at desc);
create index idx_tasks_created_at on public.tasks (created_at desc);
create index idx_tasks_customer_name on public.tasks (lower(customer_name));

create table public.task_messages (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index idx_task_messages_task on public.task_messages (task_id, created_at desc);

create table public.task_attachments (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) <= 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_task_attachments_task on public.task_attachments (task_id);

create table public.task_activity_logs (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  from_status public.task_status,
  to_status   public.task_status,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index idx_task_activity_task on public.task_activity_logs (task_id, created_at desc);
create index idx_task_activity_actor on public.task_activity_logs (actor_id, created_at desc);

create trigger trg_tasks_updated before update on public.tasks
  for each row execute function public.set_updated_at();

-- Access helper (SECURITY DEFINER avoids RLS recursion in child-table policies)
create or replace function public.can_view_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and public.is_active_user()
      and (t.assigned_to = auth.uid() or t.created_by = auth.uid())
  );
$$;

-- Field-level rules for tasks
create or replace function public.guard_task_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := auth.uid() is null or public.is_super_admin();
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
  end if;

  -- Derived timestamps
  if new.customer_message is not null
     and (tg_op = 'INSERT' or new.customer_message is distinct from old.customer_message) then
    new.customer_message_at := now();
  end if;
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger trg_tasks_guard before insert or update on public.tasks
  for each row execute function public.guard_task_write();

-- Activity history + customer message history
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
  if new.title is distinct from old.title or new.description is distinct from old.description
     or new.priority is distinct from old.priority or new.due_date is distinct from old.due_date then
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

create trigger trg_tasks_activity after insert or update on public.tasks
  for each row execute function public.log_task_activity();
create trigger trg_tasks_audit after insert or update or delete on public.tasks
  for each row execute function public.write_audit_log();

create or replace function public.log_task_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  return new;
end;
$$;
create trigger trg_task_attachments_owner before insert on public.task_attachments
  for each row execute function public.log_task_attachment();

create or replace function public.log_task_attachment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.task_activity_logs (task_id, actor_id, action, details)
  values (new.task_id, new.uploaded_by, 'attachment_uploaded', jsonb_build_object('file_name', new.file_name));
  return new;
end;
$$;
create trigger trg_task_attachments_activity after insert on public.task_attachments
  for each row execute function public.log_task_attachment_activity();

-- =============================================================================
-- ATTENDANCE
-- =============================================================================
create table public.attendance (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.profiles(id) on delete restrict,
  work_date      date not null,
  check_in_at    timestamptz,
  lunch_out_at   timestamptz,
  lunch_in_at    timestamptz,
  check_out_at   timestamptz,
  status         public.attendance_status not null default 'in_progress',
  verified_by    uuid references public.profiles(id) on delete set null,
  verified_at    timestamptz,
  admin_remarks  text check (admin_remarks is null or char_length(admin_remarks) <= 2000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (employee_id, work_date)
);
create index idx_attendance_date on public.attendance (work_date desc);
create index idx_attendance_status on public.attendance (status);

create table public.attendance_events (
  id            uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance(id) on delete cascade,
  employee_id   uuid not null references public.profiles(id) on delete restrict,
  event_type    public.attendance_event_type not null,
  occurred_at   timestamptz not null default now(),
  recorded_by   uuid references public.profiles(id) on delete set null,
  source        text not null default 'self' check (source in ('self', 'management_correction')),
  notes         text check (notes is null or char_length(notes) <= 1000),
  created_at    timestamptz not null default now(),
  unique (attendance_id, event_type)
);
create index idx_attendance_events_employee on public.attendance_events (employee_id, occurred_at desc);

create trigger trg_attendance_updated before update on public.attendance
  for each row execute function public.set_updated_at();
create trigger trg_attendance_audit after insert or update or delete on public.attendance
  for each row execute function public.write_audit_log();
create trigger trg_attendance_events_audit after insert or update or delete on public.attendance_events
  for each row execute function public.write_audit_log();

-- Management can verify/correct; employees can only write through
-- record_attendance() (which sets a transaction-local flag). Verified rows
-- are therefore locked for everyone except Management.
create or replace function public.guard_attendance_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('mgocc.attendance_writer', true), 'off') = 'on' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Attendance records can only be changed through attendance actions' using errcode = '42501';
  end if;
  if new.status = 'verified' and old.status <> 'verified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  end if;
  return new;
end;
$$;
create trigger trg_attendance_guard before update on public.attendance
  for each row execute function public.guard_attendance_update();

/**
 * record_attendance – the ONLY way staff record attendance.
 * The timestamp is taken from the database clock (never the browser) and the
 * work date from the organisation timezone. Sequence rules:
 *   check_in  → first event of the day, once
 *   lunch_out → after check_in, before check_out, once
 *   lunch_in  → after lunch_out, before check_out, once
 *   check_out → after check_in; not while on lunch; once
 */
create or replace function public.record_attendance(p_event public.attendance_event_type)
returns public.attendance_events
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_date  date := public.org_today();
  v_row   public.attendance;
  v_event public.attendance_events;
  v_now   timestamptz := now();
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  insert into public.attendance (employee_id, work_date)
  values (v_uid, v_date)
  on conflict (employee_id, work_date) do nothing;

  select * into v_row from public.attendance
  where employee_id = v_uid and work_date = v_date
  for update;

  if v_row.status = 'verified' then
    raise exception 'Today''s attendance has already been verified by Management' using errcode = 'P0001';
  end if;

  case p_event
    when 'check_in' then
      if v_row.check_in_at is not null then
        raise exception 'You have already checked in today' using errcode = 'P0001';
      end if;
    when 'lunch_out' then
      if v_row.check_in_at is null then
        raise exception 'Please check in before marking Lunch Out' using errcode = 'P0001';
      elsif v_row.check_out_at is not null then
        raise exception 'You have already checked out today' using errcode = 'P0001';
      elsif v_row.lunch_out_at is not null then
        raise exception 'Lunch Out has already been recorded today' using errcode = 'P0001';
      end if;
    when 'lunch_in' then
      if v_row.lunch_out_at is null then
        raise exception 'Please mark Lunch Out before Lunch In' using errcode = 'P0001';
      elsif v_row.check_out_at is not null then
        raise exception 'You have already checked out today' using errcode = 'P0001';
      elsif v_row.lunch_in_at is not null then
        raise exception 'Lunch In has already been recorded today' using errcode = 'P0001';
      end if;
    when 'check_out' then
      if v_row.check_in_at is null then
        raise exception 'You cannot check out before checking in' using errcode = 'P0001';
      elsif v_row.check_out_at is not null then
        raise exception 'You have already checked out today' using errcode = 'P0001';
      elsif v_row.lunch_out_at is not null and v_row.lunch_in_at is null then
        raise exception 'Please mark Lunch In before checking out' using errcode = 'P0001';
      end if;
  end case;

  insert into public.attendance_events (attendance_id, employee_id, event_type, occurred_at, recorded_by, source)
  values (v_row.id, v_uid, p_event, v_now, v_uid, 'self')
  returning * into v_event;

  -- Bypass the employee guard: this function is the trusted writer.
  perform set_config('mgocc.attendance_writer', 'on', true);
  update public.attendance set
    check_in_at  = case when p_event = 'check_in'  then v_now else check_in_at end,
    lunch_out_at = case when p_event = 'lunch_out' then v_now else lunch_out_at end,
    lunch_in_at  = case when p_event = 'lunch_in'  then v_now else lunch_in_at end,
    check_out_at = case when p_event = 'check_out' then v_now else check_out_at end,
    status       = case when p_event = 'check_out' then 'complete'::public.attendance_status else status end
  where id = v_row.id;
  perform set_config('mgocc.attendance_writer', 'off', true);

  update public.profiles set last_active_at = v_now where id = v_uid;
  return v_event;
end;
$$;

revoke all on function public.record_attendance(public.attendance_event_type) from public, anon;
grant execute on function public.record_attendance(public.attendance_event_type) to authenticated;

-- =============================================================================
-- FINANCIAL RECORDS
-- =============================================================================
create table public.financial_records (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.profiles(id) on delete restrict,
  transaction_date date not null,
  description      text not null check (char_length(description) between 3 and 500),
  category         text not null check (char_length(category) between 2 and 80),
  amount           numeric(12, 2) not null check (amount > 0),
  currency         char(3) not null default 'INR',
  payment_method   public.payment_method not null,
  reference_number text check (reference_number is null or char_length(reference_number) <= 100),
  status           public.finance_status not null default 'submitted',
  employee_remarks text check (employee_remarks is null or char_length(employee_remarks) <= 2000),
  admin_remarks    text check (admin_remarks is null or char_length(admin_remarks) <= 2000),
  reviewed_by      uuid references public.profiles(id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index idx_finance_employee_date on public.financial_records (employee_id, transaction_date desc);
create index idx_finance_status on public.financial_records (status, created_at desc);
create index idx_finance_date on public.financial_records (transaction_date desc);

create table public.financial_attachments (
  id           uuid primary key default gen_random_uuid(),
  record_id    uuid not null references public.financial_records(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) <= 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_fin_attachments_record on public.financial_attachments (record_id);

create trigger trg_finance_updated before update on public.financial_records
  for each row execute function public.set_updated_at();
create trigger trg_finance_audit after insert or update or delete on public.financial_records
  for each row execute function public.write_audit_log();
create trigger trg_fin_attachments_audit after insert or delete on public.financial_attachments
  for each row execute function public.write_audit_log();

create or replace function public.can_view_financial(p_record_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or exists (
    select 1 from public.financial_records f
    where f.id = p_record_id and f.employee_id = auth.uid() and public.is_active_user()
  );
$$;

create or replace function public.guard_financial_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := auth.uid() is null or public.is_super_admin();
begin
  if tg_op = 'INSERT' then
    if not v_admin then
      new.employee_id := auth.uid();
      if new.status not in ('pending', 'submitted') then
        raise exception 'New records must be Pending or Submitted' using errcode = '42501';
      end if;
      new.admin_remarks := null;
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
    return new;
  end if;

  if new.employee_id is distinct from old.employee_id then
    raise exception 'The record owner cannot be changed' using errcode = '42501';
  end if;

  if v_admin then
    if new.status in ('approved', 'rejected') and new.status is distinct from old.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
    return new;
  end if;

  -- Employee rules
  if old.status = 'approved' then
    raise exception 'Approved records cannot be changed' using errcode = '42501';
  end if;
  if new.status not in ('pending', 'submitted') then
    raise exception 'Only Management can approve or reject records' using errcode = '42501';
  end if;
  if new.admin_remarks is distinct from old.admin_remarks
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    raise exception 'Review fields are managed by Management' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_finance_guard before insert or update on public.financial_records
  for each row execute function public.guard_financial_write();

create or replace function public.set_uploaded_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  return new;
end;
$$;
create trigger trg_fin_attachments_owner before insert on public.financial_attachments
  for each row execute function public.set_uploaded_by();

-- =============================================================================
-- MEETINGS
-- =============================================================================
create table public.meetings (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 3 and 200),
  description  text check (description is null or char_length(description) <= 5000),
  meeting_date date not null,
  start_time   time not null,
  end_time     time not null,
  location     text check (location is null or char_length(location) <= 300),
  meeting_link text check (meeting_link is null or meeting_link ~* '^https://'),
  created_by   uuid not null references public.profiles(id) on delete restrict,
  status       public.meeting_status not null default 'scheduled',
  notes        text check (notes is null or char_length(notes) <= 20000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint meetings_time_order check (end_time > start_time)
);
create index idx_meetings_date on public.meetings (meeting_date, start_time);

create table public.meeting_participants (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  added_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (meeting_id, profile_id)
);
create index idx_meeting_participants_profile on public.meeting_participants (profile_id);

create table public.meeting_notes (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index idx_meeting_notes_meeting on public.meeting_notes (meeting_id, created_at);

create table public.meeting_attachments (
  id           uuid primary key default gen_random_uuid(),
  meeting_id   uuid not null references public.meetings(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) <= 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create trigger trg_meetings_updated before update on public.meetings
  for each row execute function public.set_updated_at();
create trigger trg_meetings_audit after insert or update or delete on public.meetings
  for each row execute function public.write_audit_log();
create trigger trg_meeting_attachments_owner before insert on public.meeting_attachments
  for each row execute function public.set_uploaded_by();

create or replace function public.can_view_meeting(p_meeting_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.meetings m
    where m.id = p_meeting_id
      and (m.created_by = auth.uid()
           or exists (select 1 from public.meeting_participants mp
                      where mp.meeting_id = m.id and mp.profile_id = auth.uid()))
  ));
$$;

create or replace function public.can_manage_meeting(p_meeting_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.meetings m where m.id = p_meeting_id and m.created_by = auth.uid()
  ));
$$;

create or replace function public.guard_meeting_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  elsif new.created_by is distinct from old.created_by then
    raise exception 'Meeting creator cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_meetings_guard before insert or update on public.meetings
  for each row execute function public.guard_meeting_write();

create or replace function public.set_meeting_child_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'meeting_participants' then
    new.added_by := coalesce(auth.uid(), new.added_by);
  else
    new.author_id := coalesce(auth.uid(), new.author_id);
  end if;
  return new;
end;
$$;
create trigger trg_meeting_participants_actor before insert on public.meeting_participants
  for each row execute function public.set_meeting_child_actor();
create trigger trg_meeting_notes_actor before insert on public.meeting_notes
  for each row execute function public.set_meeting_child_actor();

-- =============================================================================
-- B2B PARTNERS
-- =============================================================================
create table public.b2b_partners (
  id              uuid primary key default gen_random_uuid(),
  company_name    text not null check (char_length(company_name) between 2 and 200),
  contact_person  text check (contact_person is null or char_length(contact_person) <= 200),
  contact_number  text check (contact_number is null or contact_number ~ '^\+?[0-9 ()-]{7,20}$'),
  email           text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address         text check (address is null or char_length(address) <= 1000),
  country         text check (country is null or char_length(country) <= 100),
  partner_type    text check (partner_type is null or char_length(partner_type) <= 100),
  assigned_to     uuid references public.profiles(id) on delete set null,
  mou_status      public.mou_status not null default 'not_started',
  business_status public.b2b_business_status not null default 'new_lead',
  follow_up_date  date,
  notes           text check (notes is null or char_length(notes) <= 20000),
  created_by      uuid not null references public.profiles(id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index idx_b2b_assigned on public.b2b_partners (assigned_to, business_status);
create index idx_b2b_follow_up on public.b2b_partners (follow_up_date);

create table public.b2b_activity_logs (
  id         uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.b2b_partners(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_b2b_activity_partner on public.b2b_activity_logs (partner_id, created_at desc);

create table public.b2b_attachments (
  id           uuid primary key default gen_random_uuid(),
  partner_id   uuid not null references public.b2b_partners(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) <= 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create trigger trg_b2b_updated before update on public.b2b_partners
  for each row execute function public.set_updated_at();
create trigger trg_b2b_audit after insert or update or delete on public.b2b_partners
  for each row execute function public.write_audit_log();
create trigger trg_b2b_attachments_owner before insert on public.b2b_attachments
  for each row execute function public.set_uploaded_by();

create or replace function public.can_view_partner(p_partner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.b2b_partners b
    where b.id = p_partner_id and (b.assigned_to = auth.uid() or b.created_by = auth.uid())
  ));
$$;

create or replace function public.guard_b2b_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := auth.uid() is null or public.is_super_admin();
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if not v_admin then new.assigned_to := auth.uid(); end if;
    return new;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'Partner creator cannot be changed' using errcode = '42501';
  end if;
  if not v_admin and (new.assigned_to is distinct from old.assigned_to
                      or new.company_name is distinct from old.company_name) then
    raise exception 'Only Management can reassign partners or rename companies' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_b2b_guard before insert or update on public.b2b_partners
  for each row execute function public.guard_b2b_write();

create or replace function public.log_b2b_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select p.id from public.profiles p where p.id = auth.uid());
begin
  if tg_op = 'INSERT' then
    insert into public.b2b_activity_logs (partner_id, actor_id, action) values (new.id, v_actor, 'created');
    return new;
  end if;
  if new.mou_status is distinct from old.mou_status then
    insert into public.b2b_activity_logs (partner_id, actor_id, action, details)
    values (new.id, v_actor, 'mou_status_changed', jsonb_build_object('from', old.mou_status, 'to', new.mou_status));
  end if;
  if new.business_status is distinct from old.business_status then
    insert into public.b2b_activity_logs (partner_id, actor_id, action, details)
    values (new.id, v_actor, 'business_status_changed', jsonb_build_object('from', old.business_status, 'to', new.business_status));
  end if;
  if new.follow_up_date is distinct from old.follow_up_date then
    insert into public.b2b_activity_logs (partner_id, actor_id, action, details)
    values (new.id, v_actor, 'follow_up_recorded', jsonb_build_object('follow_up_date', new.follow_up_date));
  end if;
  if new.notes is distinct from old.notes then
    insert into public.b2b_activity_logs (partner_id, actor_id, action) values (new.id, v_actor, 'notes_added');
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.b2b_activity_logs (partner_id, actor_id, action, details)
    values (new.id, v_actor, 'reassigned', jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
  end if;
  if (new.contact_person, new.contact_number, new.email, new.address, new.country, new.partner_type, new.company_name)
     is distinct from
     (old.contact_person, old.contact_number, old.email, old.address, old.country, old.partner_type, old.company_name) then
    insert into public.b2b_activity_logs (partner_id, actor_id, action) values (new.id, v_actor, 'details_updated');
  end if;
  return new;
end;
$$;
create trigger trg_b2b_activity after insert or update on public.b2b_partners
  for each row execute function public.log_b2b_activity();

-- =============================================================================
-- ANNOUNCEMENTS
-- =============================================================================
create table public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 3 and 200),
  body         text not null check (char_length(body) between 1 and 20000),
  status       public.announcement_status not null default 'draft',
  audience     public.announcement_audience not null default 'all',
  publish_at   timestamptz not null default now(),
  published_at timestamptz,
  created_by   uuid not null references public.profiles(id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index idx_announcements_status_publish on public.announcements (status, publish_at desc);

create table public.announcement_targets (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  profile_id      uuid not null references public.profiles(id) on delete cascade,
  primary key (announcement_id, profile_id)
);
create index idx_announcement_targets_profile on public.announcement_targets (profile_id);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  profile_id      uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, profile_id)
);

create trigger trg_announcements_updated before update on public.announcements
  for each row execute function public.set_updated_at();
create trigger trg_announcements_audit after insert or update or delete on public.announcements
  for each row execute function public.write_audit_log();

create or replace function public.guard_announcement_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger trg_announcements_guard before insert or update on public.announcements
  for each row execute function public.guard_announcement_write();

create or replace function public.can_view_announcement(p_announcement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.announcements a
    where a.id = p_announcement_id
      and a.status = 'published'
      and a.publish_at <= now()
      and (a.audience = 'all'
           or exists (select 1 from public.announcement_targets t
                      where t.announcement_id = a.id and t.profile_id = auth.uid()))
  ));
$$;

-- Grant helper execution to signed-in users only
revoke all on function public.can_view_task(uuid) from public, anon;
revoke all on function public.can_view_financial(uuid) from public, anon;
revoke all on function public.can_view_meeting(uuid) from public, anon;
revoke all on function public.can_manage_meeting(uuid) from public, anon;
revoke all on function public.can_view_partner(uuid) from public, anon;
revoke all on function public.can_view_announcement(uuid) from public, anon;
grant execute on function public.can_view_task(uuid) to authenticated;
grant execute on function public.can_view_financial(uuid) to authenticated;
grant execute on function public.can_view_meeting(uuid) to authenticated;
grant execute on function public.can_manage_meeting(uuid) to authenticated;
grant execute on function public.can_view_partner(uuid) to authenticated;
grant execute on function public.can_view_announcement(uuid) to authenticated;
