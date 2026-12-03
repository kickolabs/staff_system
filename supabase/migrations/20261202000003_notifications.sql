-- =============================================================================
-- MG-OCC · Migration 3 · Notification system (plan §15)
-- -----------------------------------------------------------------------------
-- Flow:  business table trigger
--          → emit_notification_event()    (idempotent via unique dedupe_key)
--          → notifications                (in-app, real-time via Supabase Realtime)
--          → notification_deliveries      (external channels, status = pending)
--          → process-notifications worker (server-side; WhatsApp/Push/SMS/Email)
--          → provider webhooks update delivery status
-- Provider credentials NEVER live in the database; they are server-side
-- environment variables only.
-- =============================================================================

create type public.notification_channel as enum ('whatsapp', 'website', 'push', 'sms', 'email');
create type public.delivery_status as enum ('pending', 'processing', 'sent', 'delivered', 'read', 'failed');

-- ---------------------------------------------------------------------------
-- notification_preferences (one row per Management recipient)
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  id                     uuid primary key default gen_random_uuid(),
  profile_id             uuid not null unique references public.profiles(id) on delete cascade,
  display_name           text not null,
  mobile_number          text check (mobile_number is null or mobile_number ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp_number        text check (whatsapp_number is null or whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp_verified_at   timestamptz,
  email                  text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  preferred_channel      public.notification_channel not null default 'whatsapp',
  whatsapp_enabled       boolean not null default false,
  website_enabled        boolean not null default true,
  push_enabled           boolean not null default false,
  sms_enabled            boolean not null default false,
  email_enabled          boolean not null default false,
  send_to_all_channels   boolean not null default false,
  -- Per-event-type opt-out: {"task.created": false, ...}. Missing key = enabled.
  event_types            jsonb not null default '{}'::jsonb,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create trigger trg_notif_prefs_updated before update on public.notification_preferences
  for each row execute function public.set_updated_at();
create trigger trg_notif_prefs_audit after insert or update or delete on public.notification_preferences
  for each row execute function public.write_audit_log();

-- Changing the WhatsApp number clears its verification (plan §15 test 11).
create or replace function public.reset_whatsapp_verification()
returns trigger
language plpgsql
as $$
begin
  if new.whatsapp_number is distinct from old.whatsapp_number then
    new.whatsapp_verified_at := null;
  end if;
  return new;
end;
$$;
create trigger trg_notif_prefs_whatsapp before update on public.notification_preferences
  for each row execute function public.reset_whatsapp_verification();

-- ---------------------------------------------------------------------------
-- notification_templates
-- ---------------------------------------------------------------------------
create table public.notification_templates (
  id                     uuid primary key default gen_random_uuid(),
  event_type             text not null,
  channel                public.notification_channel not null,
  provider_template_name text,                 -- e.g. approved WhatsApp template name
  language_code          text not null default 'en',
  title_template         text not null,
  body_template          text not null,
  is_active              boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (event_type, channel)
);
create trigger trg_notif_templates_updated before update on public.notification_templates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- notification_events (one per business event; dedupe_key = idempotency)
-- ---------------------------------------------------------------------------
create table public.notification_events (
  id                  uuid primary key default gen_random_uuid(),
  event_type          text not null,
  dedupe_key          text not null unique,
  category            text not null check (category in ('task', 'attendance', 'finance', 'meeting', 'b2b', 'staff', 'announcement', 'system')),
  actor_id            uuid references public.profiles(id) on delete set null,
  title               text not null,
  body                text not null,
  link                text,
  payload             jsonb not null default '{}'::jsonb,
  task_id             uuid references public.tasks(id) on delete set null,
  attendance_event_id uuid references public.attendance_events(id) on delete set null,
  attendance_id       uuid references public.attendance(id) on delete set null,
  financial_record_id uuid references public.financial_records(id) on delete set null,
  meeting_id          uuid references public.meetings(id) on delete set null,
  b2b_partner_id      uuid references public.b2b_partners(id) on delete set null,
  subject_profile_id  uuid references public.profiles(id) on delete set null,
  audit_log_id        uuid references public.audit_logs(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index idx_notif_events_created on public.notification_events (created_at desc);
create index idx_notif_events_actor on public.notification_events (actor_id, created_at desc);
create index idx_notif_events_type on public.notification_events (event_type);

-- ---------------------------------------------------------------------------
-- notifications (in-app notification centre)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_id     uuid references public.notification_events(id) on delete cascade,
  actor_id     uuid references public.profiles(id) on delete set null,
  category     text not null,
  event_type   text not null,
  title        text not null,
  body         text not null,
  link         text,
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  unique (recipient_id, event_id)
);
create index idx_notifications_recipient on public.notifications (recipient_id, created_at desc);
create index idx_notifications_unread on public.notifications (recipient_id) where read_at is null;

-- Recipients may only flip read_at.
create or replace function public.guard_notification_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and (
       new.recipient_id is distinct from old.recipient_id or new.event_id is distinct from old.event_id
    or new.title is distinct from old.title or new.body is distinct from old.body
    or new.link is distinct from old.link or new.category is distinct from old.category
    or new.event_type is distinct from old.event_type or new.actor_id is distinct from old.actor_id) then
    raise exception 'Only the read state of a notification can be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_notifications_guard before update on public.notifications
  for each row execute function public.guard_notification_update();

-- ---------------------------------------------------------------------------
-- notification_deliveries (external channel delivery tracking)
-- ---------------------------------------------------------------------------
create table public.notification_deliveries (
  id                   uuid primary key default gen_random_uuid(),
  event_id             uuid not null references public.notification_events(id) on delete cascade,
  notification_id      uuid references public.notifications(id) on delete set null,
  recipient_profile_id uuid references public.profiles(id) on delete set null,
  employee_id          uuid references public.profiles(id) on delete set null,
  recipient_address    text,
  channel              public.notification_channel not null,
  message              text not null,
  status               public.delivery_status not null default 'pending',
  provider             text,
  provider_message_id  text,
  provider_response    jsonb,
  retry_count          integer not null default 0 check (retry_count >= 0),
  max_retries          integer not null default 5 check (max_retries between 0 and 20),
  next_attempt_at      timestamptz not null default now(),
  sent_at              timestamptz,
  delivered_at         timestamptz,
  read_at              timestamptz,
  error_message        text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (event_id, recipient_profile_id, channel)
);
create index idx_deliveries_queue on public.notification_deliveries (next_attempt_at)
  where status in ('pending', 'failed');
create index idx_deliveries_provider_msg on public.notification_deliveries (provider, provider_message_id);
create index idx_deliveries_created on public.notification_deliveries (created_at desc);

create trigger trg_deliveries_updated before update on public.notification_deliveries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- push_subscriptions (Web Push; FCM-ready via platform column)
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  platform     text not null default 'web' check (platform in ('web', 'fcm', 'apns')),
  endpoint     text not null unique check (endpoint ~* '^https://'),
  p256dh       text,
  auth_secret  text,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
create index idx_push_subscriptions_profile on public.push_subscriptions (profile_id);

-- ---------------------------------------------------------------------------
-- notification_provider_logs (raw provider requests / responses / webhooks)
-- ---------------------------------------------------------------------------
create table public.notification_provider_logs (
  id          uuid primary key default gen_random_uuid(),
  delivery_id uuid references public.notification_deliveries(id) on delete cascade,
  provider    text not null,
  direction   text not null check (direction in ('request', 'response', 'webhook')),
  status_code integer,
  payload     jsonb,
  created_at  timestamptz not null default now()
);
create index idx_provider_logs_delivery on public.notification_provider_logs (delivery_id, created_at);

-- =============================================================================
-- Formatting helpers (organisation timezone)
-- =============================================================================
create or replace function public.org_format_date(p_ts timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select to_char(p_ts at time zone (select timezone from public.org_settings limit 1), 'DD-Mon-YYYY');
$$;

create or replace function public.org_format_time(p_ts timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select to_char(p_ts at time zone (select timezone from public.org_settings limit 1), 'HH12:MI AM');
$$;

create or replace function public.profile_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select full_name from public.profiles where id = p_id), 'System');
$$;

-- =============================================================================
-- Core fan-out function
-- =============================================================================
create or replace function public.emit_notification_event(
  p_event_type  text,
  p_dedupe_key  text,
  p_category    text,
  p_actor_id    uuid,
  p_title       text,
  p_body        text,
  p_link        text,
  p_refs        jsonb default '{}'::jsonb,
  p_recipients  uuid[] default null      -- null = all active Management accounts
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id   uuid;
  v_recipient  record;
  v_notif_id   uuid;
  v_message    text := p_title || E'\n\n' || p_body;
  v_channels   public.notification_channel[];
  v_channel    public.notification_channel;
  v_address    text;
  v_portal     text := (select portal_url from public.org_settings limit 1);
begin
  insert into public.notification_events (
    event_type, dedupe_key, category, actor_id, title, body, link, payload,
    task_id, attendance_event_id, attendance_id, financial_record_id, meeting_id,
    b2b_partner_id, subject_profile_id
  ) values (
    p_event_type, p_dedupe_key, p_category, p_actor_id, p_title, p_body, p_link, p_refs,
    (p_refs ->> 'task_id')::uuid, (p_refs ->> 'attendance_event_id')::uuid,
    (p_refs ->> 'attendance_id')::uuid, (p_refs ->> 'financial_record_id')::uuid,
    (p_refs ->> 'meeting_id')::uuid, (p_refs ->> 'b2b_partner_id')::uuid,
    (p_refs ->> 'subject_profile_id')::uuid
  )
  on conflict (dedupe_key) do nothing
  returning id into v_event_id;

  -- Duplicate event: nothing more to do (plan §15 test 10).
  if v_event_id is null then
    return null;
  end if;

  for v_recipient in
    select p.id, p.role,
           np.whatsapp_number, np.mobile_number, np.email, np.preferred_channel,
           np.whatsapp_enabled, np.website_enabled, np.push_enabled, np.sms_enabled,
           np.email_enabled, np.send_to_all_channels, np.event_types
    from public.profiles p
    left join public.notification_preferences np on np.profile_id = p.id
    where p.status = 'active'
      and (p_actor_id is null or p.id <> p_actor_id)
      and (case when p_recipients is null then p.role = 'super_admin' else p.id = any(p_recipients) end)
  loop
    -- Employees only get in-app notifications.
    if v_recipient.role <> 'super_admin' then
      insert into public.notifications (recipient_id, event_id, actor_id, category, event_type, title, body, link)
      values (v_recipient.id, v_event_id, p_actor_id, p_category, p_event_type, p_title, p_body, p_link)
      on conflict do nothing;
      continue;
    end if;

    -- Per-event opt-out
    if coalesce((v_recipient.event_types ->> p_event_type)::boolean, true) = false then
      continue;
    end if;

    v_notif_id := null;
    if coalesce(v_recipient.website_enabled, true) then
      insert into public.notifications (recipient_id, event_id, actor_id, category, event_type, title, body, link)
      values (v_recipient.id, v_event_id, p_actor_id, p_category, p_event_type, p_title, p_body, p_link)
      on conflict do nothing
      returning id into v_notif_id;
    end if;

    -- External channels in priority order: WhatsApp → Push → SMS → Email
    -- (preferred channel first). Unless send_to_all_channels is on, only the
    -- first enabled channel is queued; the worker falls back on failure.
    v_channels := array[]::public.notification_channel[];
    foreach v_channel in array (
      select array_agg(c order by (c = v_recipient.preferred_channel) desc, ord)
      from unnest(array['whatsapp', 'push', 'sms', 'email']::public.notification_channel[]) with ordinality as t(c, ord)
    ) loop
      if (v_channel = 'whatsapp' and coalesce(v_recipient.whatsapp_enabled, false) and v_recipient.whatsapp_number is not null)
      or (v_channel = 'push'     and coalesce(v_recipient.push_enabled, false))
      or (v_channel = 'sms'      and coalesce(v_recipient.sms_enabled, false) and v_recipient.mobile_number is not null)
      or (v_channel = 'email'    and coalesce(v_recipient.email_enabled, false) and v_recipient.email is not null) then
        v_channels := v_channels || v_channel;
        exit when not coalesce(v_recipient.send_to_all_channels, false);
      end if;
    end loop;

    foreach v_channel in array v_channels loop
      v_address := case v_channel
        when 'whatsapp' then v_recipient.whatsapp_number
        when 'sms'      then v_recipient.mobile_number
        when 'email'    then v_recipient.email
        else null end;
      insert into public.notification_deliveries (
        event_id, notification_id, recipient_profile_id, employee_id, recipient_address, channel, message
      ) values (
        v_event_id, v_notif_id, v_recipient.id, p_actor_id, v_address, v_channel,
        v_message || case when p_link is not null then E'\n\n' || v_portal || p_link else '' end
      )
      on conflict do nothing;
    end loop;
  end loop;

  return v_event_id;
end;
$$;

revoke all on function public.emit_notification_event(text, text, text, uuid, text, text, text, jsonb, uuid[]) from public, anon, authenticated;

-- =============================================================================
-- Event triggers per module
-- =============================================================================

-- TASKS (driven by task_activity_logs so every logged change notifies)
create or replace function public.notify_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task     public.tasks;
  v_activity text;
  v_status   text;
begin
  select * into v_task from public.tasks where id = new.task_id;
  v_activity := case new.action
    when 'created'                then 'Task Created'
    when 'completed'              then 'Task Completed'
    when 'status_changed'         then 'Status Changed: ' || coalesce(initcap(replace(new.from_status::text, '_', ' ')), '-')
                                       || ' → ' || coalesce(initcap(replace(new.to_status::text, '_', ' ')), '-')
    when 'details_updated'        then 'Task Details Updated'
    when 'customer_message_added' then 'Customer Message Added'
    when 'customer_info_updated'  then 'Customer Information Updated'
    when 'internal_notes_added'   then 'Internal Notes Added'
    when 'attachment_uploaded'    then 'Attachment Uploaded: ' || coalesce(new.details ->> 'file_name', '')
    when 'submitted_for_review'   then 'Task Submitted for Review'
    when 'reassigned'             then 'Task Reassigned'
    else initcap(replace(new.action, '_', ' ')) end;
  v_status := initcap(replace(v_task.status::text, '_', ' '));

  perform public.emit_notification_event(
    'task.' || new.action,
    'task_activity:' || new.id,
    'task',
    new.actor_id,
    'MG-OCC – TASK UPDATE',
    'Employee: ' || public.profile_name(new.actor_id) || E'\n' ||
    'Activity: ' || v_activity || E'\n' ||
    'Task: ' || v_task.title || E'\n' ||
    'Customer: ' || coalesce(v_task.customer_name, '-') || E'\n' ||
    'Status: ' || v_status || E'\n' ||
    'Date: ' || public.org_format_date(new.created_at) || E'\n' ||
    'Time: ' || public.org_format_time(new.created_at),
    '/tasks/' || v_task.id,
    jsonb_build_object('task_id', v_task.id)
  );

  -- Assignment by someone else → notify the assignee (employee notification).
  if (new.action = 'created' or new.action = 'reassigned')
     and v_task.assigned_to is distinct from new.actor_id then
    perform public.emit_notification_event(
      'task.assigned',
      'task_assigned:' || new.id,
      'task',
      new.actor_id,
      'New task assigned to you',
      v_task.title || coalesce(' · Due ' || to_char(v_task.due_date, 'DD-Mon-YYYY'), ''),
      '/tasks/' || v_task.id,
      jsonb_build_object('task_id', v_task.id),
      array[v_task.assigned_to]
    );
  end if;
  return new;
end;
$$;
create trigger trg_task_activity_notify after insert on public.task_activity_logs
  for each row execute function public.notify_task_activity();

-- ATTENDANCE
create or replace function public.notify_attendance_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text := case new.event_type
    when 'check_in' then 'Check-in' when 'lunch_out' then 'Lunch Out'
    when 'lunch_in' then 'Lunch In' else 'Check-out' end;
begin
  perform public.emit_notification_event(
    'attendance.' || new.event_type,
    'attendance_event:' || new.id,
    'attendance',
    new.employee_id,
    'MG-OCC – ATTENDANCE UPDATE',
    'Employee: ' || public.profile_name(new.employee_id) || E'\n' ||
    'Activity: ' || v_label || E'\n' ||
    'Date: ' || public.org_format_date(new.occurred_at) || E'\n' ||
    'Time: ' || public.org_format_time(new.occurred_at) || E'\n' ||
    'Status: Attendance Recorded',
    '/attendance?employee=' || new.employee_id,
    jsonb_build_object('attendance_event_id', new.id, 'attendance_id', new.attendance_id)
  );
  return new;
end;
$$;
create trigger trg_attendance_events_notify after insert on public.attendance_events
  for each row execute function public.notify_attendance_event();

-- FINANCE
create or replace function public.notify_financial_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select p.id from public.profiles p where p.id = auth.uid());
  v_activity text;
  v_type     text;
begin
  if tg_op = 'INSERT' then
    v_type := 'finance.submitted'; v_activity := 'Financial Record Submitted';
  elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
    -- Review outcome → tell the employee.
    perform public.emit_notification_event(
      'finance.reviewed',
      'finance_review:' || new.id || ':' || extract(epoch from new.updated_at),
      'finance', v_actor,
      'Financial record ' || new.status::text,
      new.description || ' · INR ' || to_char(new.amount, 'FM99,99,99,990.00')
        || coalesce(E'\nRemarks: ' || new.admin_remarks, ''),
      '/finance/' || new.id,
      jsonb_build_object('financial_record_id', new.id),
      array[new.employee_id]
    );
    return new;
  elsif new.status = 'submitted' and old.status is distinct from 'submitted' then
    v_type := 'finance.submitted_for_approval'; v_activity := 'Submitted for Approval';
  elsif new.employee_remarks is distinct from old.employee_remarks then
    v_type := 'finance.remarks_added'; v_activity := 'Financial Remarks Added';
  else
    v_type := 'finance.updated'; v_activity := 'Financial Submission Updated';
  end if;

  perform public.emit_notification_event(
    v_type,
    'finance:' || new.id || ':' || tg_op || ':' || extract(epoch from new.updated_at),
    'finance', v_actor,
    'MG-OCC – FINANCIAL SUBMISSION',
    'Employee: ' || public.profile_name(new.employee_id) || E'\n' ||
    'Activity: ' || v_activity || E'\n' ||
    'Description: ' || new.description || E'\n' ||
    'Amount: ' || new.currency || ' ' || to_char(new.amount, 'FM99,99,99,990.00') || E'\n' ||
    'Status: ' || initcap(new.status::text) || E'\n' ||
    'Date: ' || public.org_format_date(now()) || E'\n' ||
    'Action Required: Management Review',
    '/finance/' || new.id,
    jsonb_build_object('financial_record_id', new.id)
  );
  return new;
end;
$$;
create trigger trg_finance_notify after insert or update on public.financial_records
  for each row execute function public.notify_financial_record();

create or replace function public.notify_financial_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.financial_records;
begin
  select * into v_rec from public.financial_records where id = new.record_id;
  perform public.emit_notification_event(
    'finance.receipt_uploaded',
    'finance_attachment:' || new.id,
    'finance', new.uploaded_by,
    'MG-OCC – FINANCIAL SUBMISSION',
    'Employee: ' || public.profile_name(new.uploaded_by) || E'\n' ||
    'Activity: Receipt Uploaded (' || new.file_name || ')' || E'\n' ||
    'Description: ' || v_rec.description || E'\n' ||
    'Amount: ' || v_rec.currency || ' ' || to_char(v_rec.amount, 'FM99,99,99,990.00') || E'\n' ||
    'Date: ' || public.org_format_date(new.created_at),
    '/finance/' || v_rec.id,
    jsonb_build_object('financial_record_id', v_rec.id)
  );
  return new;
end;
$$;
create trigger trg_fin_attachments_notify after insert on public.financial_attachments
  for each row execute function public.notify_financial_attachment();

-- MEETINGS
create or replace function public.notify_meeting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select p.id from public.profiles p where p.id = auth.uid());
  v_type     text;
  v_activity text;
  v_participants uuid[];
begin
  if tg_op = 'INSERT' then
    v_type := 'meeting.created'; v_activity := 'Meeting Created';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_type := 'meeting.cancelled'; v_activity := 'Meeting Cancelled';
  elsif new.notes is distinct from old.notes then
    v_type := 'meeting.notes_submitted'; v_activity := 'Meeting Notes Submitted';
  else
    v_type := 'meeting.updated'; v_activity := 'Meeting Updated';
  end if;

  perform public.emit_notification_event(
    v_type,
    'meeting:' || new.id || ':' || tg_op || ':' || extract(epoch from new.updated_at),
    'meeting', v_actor,
    'MG-OCC – MEETING UPDATE',
    'By: ' || public.profile_name(v_actor) || E'\n' ||
    'Activity: ' || v_activity || E'\n' ||
    'Meeting: ' || new.title || E'\n' ||
    'Date: ' || to_char(new.meeting_date, 'DD-Mon-YYYY') || E'\n' ||
    'Time: ' || to_char(new.start_time, 'HH12:MI AM') || ' – ' || to_char(new.end_time, 'HH12:MI AM'),
    '/meetings/' || new.id,
    jsonb_build_object('meeting_id', new.id)
  );

  -- Notify participants of updates (not on insert: participants are added after).
  if tg_op = 'UPDATE' then
    select array_agg(profile_id) into v_participants
    from public.meeting_participants where meeting_id = new.id;
    if v_participants is not null then
      perform public.emit_notification_event(
        v_type || '.participant',
        'meeting_participants:' || new.id || ':' || extract(epoch from new.updated_at),
        'meeting', v_actor,
        v_activity || ': ' || new.title,
        to_char(new.meeting_date, 'DD-Mon-YYYY') || ' · ' || to_char(new.start_time, 'HH12:MI AM'),
        '/meetings/' || new.id,
        jsonb_build_object('meeting_id', new.id),
        v_participants
      );
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_meetings_notify after insert or update on public.meetings
  for each row execute function public.notify_meeting();

create or replace function public.notify_meeting_participant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting public.meetings;
begin
  select * into v_meeting from public.meetings where id = new.meeting_id;
  perform public.emit_notification_event(
    'meeting.participant_added',
    'meeting_participant:' || new.meeting_id || ':' || new.profile_id,
    'meeting', new.added_by,
    'MG-OCC – MEETING UPDATE',
    'Participant added: ' || public.profile_name(new.profile_id) || E'\n' ||
    'Meeting: ' || v_meeting.title || E'\n' ||
    'Date: ' || to_char(v_meeting.meeting_date, 'DD-Mon-YYYY'),
    '/meetings/' || v_meeting.id,
    jsonb_build_object('meeting_id', v_meeting.id)
  );
  perform public.emit_notification_event(
    'meeting.invited',
    'meeting_invite:' || new.meeting_id || ':' || new.profile_id,
    'meeting', new.added_by,
    'You have been added to a meeting',
    v_meeting.title || ' · ' || to_char(v_meeting.meeting_date, 'DD-Mon-YYYY') || ' ' || to_char(v_meeting.start_time, 'HH12:MI AM'),
    '/meetings/' || v_meeting.id,
    jsonb_build_object('meeting_id', v_meeting.id),
    array[new.profile_id]
  );
  return new;
end;
$$;
create trigger trg_meeting_participants_notify after insert on public.meeting_participants
  for each row execute function public.notify_meeting_participant();

create or replace function public.notify_meeting_note()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting public.meetings;
begin
  select * into v_meeting from public.meetings where id = new.meeting_id;
  perform public.emit_notification_event(
    'meeting.notes_submitted',
    'meeting_note:' || new.id,
    'meeting', new.author_id,
    'MG-OCC – MEETING UPDATE',
    'By: ' || public.profile_name(new.author_id) || E'\n' ||
    'Activity: Meeting Notes Submitted' || E'\n' ||
    'Meeting: ' || v_meeting.title,
    '/meetings/' || v_meeting.id,
    jsonb_build_object('meeting_id', v_meeting.id)
  );
  return new;
end;
$$;
create trigger trg_meeting_notes_notify after insert on public.meeting_notes
  for each row execute function public.notify_meeting_note();

-- B2B
create or replace function public.notify_b2b_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partner public.b2b_partners;
  v_activity text;
begin
  select * into v_partner from public.b2b_partners where id = new.partner_id;
  v_activity := case new.action
    when 'created'                 then 'New B2B Partner Added'
    when 'mou_status_changed'      then 'MOU Status: ' || initcap(replace(new.details ->> 'to', '_', ' '))
    when 'business_status_changed' then 'Business Status: ' || initcap(replace(new.details ->> 'to', '_', ' '))
    when 'follow_up_recorded'      then 'Follow-up Recorded'
    when 'notes_added'             then 'Partner Notes Added'
    when 'reassigned'              then 'Partner Reassigned'
    else 'Partner Information Updated' end;

  perform public.emit_notification_event(
    'b2b.' || new.action,
    'b2b_activity:' || new.id,
    'b2b', new.actor_id,
    'MG-OCC – B2B PARTNER UPDATE',
    'Employee: ' || public.profile_name(new.actor_id) || E'\n' ||
    'Activity: ' || v_activity || E'\n' ||
    'Partner: ' || v_partner.company_name || E'\n' ||
    'Date: ' || public.org_format_date(new.created_at) || E'\n' ||
    'Time: ' || public.org_format_time(new.created_at),
    '/b2b/' || v_partner.id,
    jsonb_build_object('b2b_partner_id', v_partner.id)
  );

  if new.action in ('created', 'reassigned') and v_partner.assigned_to is not null
     and v_partner.assigned_to is distinct from new.actor_id then
    perform public.emit_notification_event(
      'b2b.assigned',
      'b2b_assigned:' || new.id,
      'b2b', new.actor_id,
      'B2B partner assigned to you',
      v_partner.company_name,
      '/b2b/' || v_partner.id,
      jsonb_build_object('b2b_partner_id', v_partner.id),
      array[v_partner.assigned_to]
    );
  end if;
  return new;
end;
$$;
create trigger trg_b2b_activity_notify after insert on public.b2b_activity_logs
  for each row execute function public.notify_b2b_activity();

-- STAFF MANAGEMENT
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
  elsif (new.full_name, new.phone, new.designation, new.department, new.joining_date, new.email, new.avatar_path)
        is distinct from
        (old.full_name, old.phone, old.designation, old.department, old.joining_date, old.email, old.avatar_path) then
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
create trigger trg_profiles_notify after insert or update on public.profiles
  for each row execute function public.notify_profile_change();

-- ANNOUNCEMENTS → employees (plan §15 test 8)
create or replace function public.notify_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_targets uuid[];
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then
    return new;
  end if;

  if new.audience = 'all' then
    select array_agg(id) into v_targets from public.profiles where status = 'active';
  else
    select array_agg(profile_id) into v_targets from public.announcement_targets where announcement_id = new.id;
  end if;

  if v_targets is not null then
    perform public.emit_notification_event(
      'announcement.published',
      'announcement:' || new.id || ':' || extract(epoch from new.published_at),
      'announcement', new.created_by,
      'Staff announcement: ' || new.title,
      left(new.body, 280),
      '/news/' || new.id,
      '{}'::jsonb,
      v_targets
    );
  end if;
  return new;
end;
$$;
create trigger trg_announcements_notify after insert or update on public.announcements
  for each row execute function public.notify_announcement();

-- =============================================================================
-- Missing-attendance monitor (plan §15.5) – run by pg_cron every 5 minutes
-- Never marks anyone absent: it alerts Management and flags past incomplete
-- days as 'pending_verification' for review.
-- =============================================================================
create or replace function public.check_missing_attendance()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.org_settings;
  v_local    timestamp;
  v_today    date;
  v_now_t    time;
  v_slot     integer;
  v_emp      record;
  v_att      public.attendance;
  v_alerts   integer := 0;
begin
  select * into s from public.org_settings limit 1;
  v_local := now() at time zone s.timezone;
  v_today := v_local::date;
  v_now_t := v_local::time;

  -- Close out previous days that were never completed.
  update public.attendance
     set status = 'pending_verification'
   where work_date < v_today and status = 'in_progress';

  if not (extract(isodow from v_today)::smallint = any(s.working_days)) then
    return 0;
  end if;

  for v_emp in
    select id, full_name from public.profiles where role = 'employee' and status = 'active'
  loop
    select * into v_att from public.attendance where employee_id = v_emp.id and work_date = v_today;

    -- 1) Check-in not recorded by the alert time (up to 3 alerts, one per interval)
    if v_now_t >= s.check_in_alert_time and (v_att.id is null or v_att.check_in_at is null) then
      v_slot := floor(extract(epoch from (v_now_t - s.check_in_alert_time)) / 60 / s.reminder_interval_minutes);
      if v_slot <= 2 then
        if public.emit_notification_event(
          'attendance.missing_check_in',
          'missing_check_in:' || v_emp.id || ':' || v_today || ':' || v_slot,
          'attendance', null,
          'MG-OCC – ATTENDANCE ALERT',
          'Employee: ' || v_emp.full_name || E'\n' ||
          'Date: ' || to_char(v_today, 'DD-Mon-YYYY') || E'\n' ||
          'Alert: Check-in Not Recorded' || E'\n' ||
          'Expected Check-in: ' || to_char(s.expected_check_in, 'HH12:MI AM') || E'\n' ||
          'Alert Generated: ' || to_char(v_now_t, 'HH12:MI AM') || E'\n' ||
          'Status: Attendance Pending',
          '/attendance?employee=' || v_emp.id || '&date=' || v_today,
          jsonb_build_object('subject_profile_id', v_emp.id)
        ) is not null then
          v_alerts := v_alerts + 1;
        end if;
      end if;
    end if;

    -- 2) Still on lunch long after expected lunch-in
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
        '/attendance?employee=' || v_emp.id || '&date=' || v_today,
        jsonb_build_object('subject_profile_id', v_emp.id, 'attendance_id', v_att.id)
      ) is not null then
        v_alerts := v_alerts + 1;
      end if;
    end if;

    -- 3) Checked in but no check-out by the end-of-day reminder time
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
        '/attendance?employee=' || v_emp.id || '&date=' || v_today,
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

-- Attendance exceptions view for dashboards (Missing / Not Recorded / Pending)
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

-- Schedule the monitor with pg_cron when available (Supabase: Database → Extensions → pg_cron).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('mgocc-missing-attendance', '*/5 * * * *', 'select public.check_missing_attendance();');
exception when others then
  raise notice 'pg_cron not available (%). Enable pg_cron and run: select cron.schedule(''mgocc-missing-attendance'', ''*/5 * * * *'', ''select public.check_missing_attendance();'');', sqlerrm;
end;
$$;

-- Default WhatsApp/website templates (provider_template_name filled once approved by Meta)
insert into public.notification_templates (event_type, channel, title_template, body_template) values
  ('task.*',       'whatsapp', 'MG-OCC – TASK UPDATE',         '{{body}}\n\nPlease log in to MG-OCC to view the complete task details.\n{{link}}'),
  ('attendance.*', 'whatsapp', 'MG-OCC – ATTENDANCE UPDATE',   '{{body}}'),
  ('finance.*',    'whatsapp', 'MG-OCC – FINANCIAL SUBMISSION','{{body}}\n{{link}}'),
  ('meeting.*',    'whatsapp', 'MG-OCC – MEETING UPDATE',      '{{body}}\n{{link}}'),
  ('b2b.*',        'whatsapp', 'MG-OCC – B2B PARTNER UPDATE',  '{{body}}\n{{link}}'),
  ('staff.*',      'whatsapp', 'MG-OCC – STAFF UPDATE',        '{{body}}\n{{link}}');

-- Real-time notification centre
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when others then
  raise notice 'Could not add notifications to supabase_realtime: %', sqlerrm;
end;
$$;
