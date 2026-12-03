-- =============================================================================
-- MG-OCC · Migration 4 · Row Level Security
-- -----------------------------------------------------------------------------
-- Principle: deny by default. Every table has RLS enabled; access is granted
-- only by the policies below. Super Admin sees everything; employees see their
-- own / assigned records only. Field-level rules live in the guard triggers
-- (migration 2), so a crafted API request cannot bypass them either.
-- =============================================================================

-- Anonymous visitors get nothing from the public schema.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon;

do $$
declare
  t text;
begin
  foreach t in array array[
    'roles', 'permissions', 'role_permissions', 'profiles', 'org_settings', 'audit_logs',
    'tasks', 'task_messages', 'task_attachments', 'task_activity_logs',
    'attendance', 'attendance_events',
    'financial_records', 'financial_attachments',
    'meetings', 'meeting_participants', 'meeting_notes', 'meeting_attachments',
    'b2b_partners', 'b2b_activity_logs', 'b2b_attachments',
    'announcements', 'announcement_targets', 'announcement_reads',
    'notifications', 'notification_preferences', 'notification_templates',
    'notification_events', 'notification_deliveries', 'push_subscriptions',
    'notification_provider_logs'
  ] loop
    -- ENABLE (not FORCE): trusted SECURITY DEFINER functions run as the table
    -- owner and must be able to write activity logs / notifications.
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Roles & permissions catalogue
-- ---------------------------------------------------------------------------
create policy roles_select on public.roles for select to authenticated using ((select public.is_active_user()));
create policy roles_admin on public.roles for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy permissions_select on public.permissions for select to authenticated using ((select public.is_active_user()));
create policy permissions_admin on public.permissions for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy role_permissions_select on public.role_permissions for select to authenticated using ((select public.is_active_user()));
create policy role_permissions_admin on public.role_permissions for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

-- ---------------------------------------------------------------------------
-- Profiles: own row, or everything for Super Admin. No deletes (deactivate).
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()));
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select public.is_super_admin()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()))
  with check (id = (select auth.uid()) or (select public.is_super_admin()));

-- Minimal, non-private directory so employees can see names on shared items
-- (e.g. "Created by Management", meeting participants). No contact/HR data.
create or replace function public.staff_directory()
returns table (id uuid, full_name text, designation text, role public.app_role, status public.account_status)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.designation, p.role, p.status
  from public.profiles p
  where (select public.is_active_user())
    and (p.status = 'active' or (select public.is_super_admin()))
  order by p.role desc, p.full_name;
$$;
revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;

-- Heartbeat for "Last Active Time" (Employee Activity Monitor)
create or replace function public.touch_last_active()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.profiles set last_active_at = now()
  where id = (select auth.uid())
    and (last_active_at is null or last_active_at < now() - interval '1 minute');
$$;
revoke all on function public.touch_last_active() from public, anon;
grant execute on function public.touch_last_active() to authenticated;

-- ---------------------------------------------------------------------------
-- Organisation settings & audit
-- ---------------------------------------------------------------------------
create policy org_settings_select on public.org_settings for select to authenticated using ((select public.is_active_user()));
create policy org_settings_update on public.org_settings for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy audit_logs_select on public.audit_logs for select to authenticated using ((select public.is_super_admin()));

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------
create policy tasks_select on public.tasks for select to authenticated
  using ((select public.is_super_admin())
         or ((select public.is_active_user()) and (assigned_to = (select auth.uid()) or created_by = (select auth.uid()))));
create policy tasks_insert on public.tasks for insert to authenticated
  with check ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())));
create policy tasks_update on public.tasks for update to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())))
  with check ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())));
create policy tasks_delete on public.tasks for delete to authenticated using ((select public.is_super_admin()));

create policy task_messages_select on public.task_messages for select to authenticated
  using (public.can_view_task(task_id));
create policy task_messages_insert on public.task_messages for insert to authenticated
  with check (public.can_view_task(task_id) and author_id = (select auth.uid()));

create policy task_attachments_select on public.task_attachments for select to authenticated
  using (public.can_view_task(task_id));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (public.can_view_task(task_id));
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using ((select public.is_super_admin()));

create policy task_activity_select on public.task_activity_logs for select to authenticated
  using (public.can_view_task(task_id));

-- ---------------------------------------------------------------------------
-- Attendance: employees read own; all writes go through record_attendance().
-- ---------------------------------------------------------------------------
create policy attendance_select on public.attendance for select to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy attendance_admin_insert on public.attendance for insert to authenticated
  with check ((select public.is_super_admin()));
create policy attendance_admin_update on public.attendance for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy attendance_events_select on public.attendance_events for select to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy attendance_events_admin_insert on public.attendance_events for insert to authenticated
  with check ((select public.is_super_admin()));

-- ---------------------------------------------------------------------------
-- Financial records: no DELETE policy at all (records are never deleted).
-- ---------------------------------------------------------------------------
create policy finance_select on public.financial_records for select to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy finance_insert on public.financial_records for insert to authenticated
  with check ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid())));
create policy finance_update on public.financial_records for update to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid()) and status <> 'approved'))
  with check ((select public.is_super_admin()) or ((select public.is_active_user()) and employee_id = (select auth.uid())));

create policy fin_attachments_select on public.financial_attachments for select to authenticated
  using (public.can_view_financial(record_id));
create policy fin_attachments_insert on public.financial_attachments for insert to authenticated
  with check (public.can_view_financial(record_id));

-- ---------------------------------------------------------------------------
-- Meetings
-- ---------------------------------------------------------------------------
create policy meetings_select on public.meetings for select to authenticated
  using (public.can_view_meeting(id));
create policy meetings_insert on public.meetings for insert to authenticated
  with check ((select public.is_active_user()));
create policy meetings_update on public.meetings for update to authenticated
  using (public.can_manage_meeting(id)) with check (public.can_manage_meeting(id));
create policy meetings_delete on public.meetings for delete to authenticated
  using ((select public.is_super_admin()));

create policy meeting_participants_select on public.meeting_participants for select to authenticated
  using (public.can_view_meeting(meeting_id));
create policy meeting_participants_insert on public.meeting_participants for insert to authenticated
  with check (public.can_manage_meeting(meeting_id));
create policy meeting_participants_delete on public.meeting_participants for delete to authenticated
  using (public.can_manage_meeting(meeting_id));

create policy meeting_notes_select on public.meeting_notes for select to authenticated
  using (public.can_view_meeting(meeting_id));
create policy meeting_notes_insert on public.meeting_notes for insert to authenticated
  with check (public.can_view_meeting(meeting_id) and author_id = (select auth.uid()));

create policy meeting_attachments_select on public.meeting_attachments for select to authenticated
  using (public.can_view_meeting(meeting_id));
create policy meeting_attachments_insert on public.meeting_attachments for insert to authenticated
  with check (public.can_view_meeting(meeting_id));

-- ---------------------------------------------------------------------------
-- B2B partners
-- ---------------------------------------------------------------------------
create policy b2b_select on public.b2b_partners for select to authenticated
  using ((select public.is_super_admin())
         or ((select public.is_active_user()) and (assigned_to = (select auth.uid()) or created_by = (select auth.uid()))));
create policy b2b_insert on public.b2b_partners for insert to authenticated
  with check ((select public.is_active_user()));
create policy b2b_update on public.b2b_partners for update to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())))
  with check ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())));
create policy b2b_delete on public.b2b_partners for delete to authenticated
  using ((select public.is_super_admin()));

create policy b2b_activity_select on public.b2b_activity_logs for select to authenticated
  using (public.can_view_partner(partner_id));

create policy b2b_attachments_select on public.b2b_attachments for select to authenticated
  using (public.can_view_partner(partner_id));
create policy b2b_attachments_insert on public.b2b_attachments for insert to authenticated
  with check (public.can_view_partner(partner_id));

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
create policy announcements_select on public.announcements for select to authenticated
  using (public.can_view_announcement(id));
create policy announcements_admin on public.announcements for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy announcement_targets_select on public.announcement_targets for select to authenticated
  using ((select public.is_super_admin()) or profile_id = (select auth.uid()));
create policy announcement_targets_admin on public.announcement_targets for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy announcement_reads_select on public.announcement_reads for select to authenticated
  using ((select public.is_super_admin()) or profile_id = (select auth.uid()));
create policy announcement_reads_insert on public.announcement_reads for insert to authenticated
  with check (profile_id = (select auth.uid()) and public.can_view_announcement(announcement_id));

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- Management-only configuration & history (plan §15.15, test 12)
create policy notif_prefs_admin on public.notification_preferences for all to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin())
              and exists (select 1 from public.profiles p where p.id = profile_id and p.role = 'super_admin'));

create policy notif_templates_select on public.notification_templates for select to authenticated
  using ((select public.is_super_admin()));
create policy notif_templates_update on public.notification_templates for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

create policy notif_events_select on public.notification_events for select to authenticated
  using ((select public.is_super_admin()));
create policy notif_deliveries_select on public.notification_deliveries for select to authenticated
  using ((select public.is_super_admin()));
create policy notif_provider_logs_select on public.notification_provider_logs for select to authenticated
  using ((select public.is_super_admin()));

create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (profile_id = (select auth.uid()) or (select public.is_super_admin()))
  with check (profile_id = (select auth.uid()));

-- Recipients mark notifications read in bulk
create or replace function public.mark_all_notifications_read()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with updated as (
    update public.notifications set read_at = now()
    where recipient_id = (select auth.uid()) and read_at is null
    returning 1
  )
  select count(*)::integer from updated;
$$;
revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;
