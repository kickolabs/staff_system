-- =============================================================================
-- MG-OCC · Migration 22 · Security hardening (Enhancement H audit findings)
-- 1. Pin search_path on helper functions flagged by the Supabase security
--    advisor (lint 0011). Their bodies only use pg_catalog, so '' is safe.
-- 2. Least privilege: helper functions callable through the API must not be
--    executable by the anon role (profile_name would reveal a staff name for a
--    known id). Signed-in users keep access; RLS/policies depend on these.
-- Trigger functions are not callable through the API and are left unchanged.
-- =============================================================================

alter function public.bill_cycle_due(date, public.bill_frequency, integer, integer) set search_path = '';
alter function public.completion_result(timestamptz, timestamptz) set search_path = '';
alter function public.leave_days_label(numeric) set search_path = '';
alter function public.permission_leave_days(integer) set search_path = '';
alter function public.safe_date(integer, integer, integer) set search_path = '';
alter function public.try_uuid(text) set search_path = '';
alter function public.set_updated_at() set search_path = '';
alter function public.reset_whatsapp_verification() set search_path = '';

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.can_view_bill(uuid)',
    'public.can_view_reminder(uuid)',
    'public.profile_name(uuid)',
    'public.org_format_date(timestamptz)',
    'public.org_format_time(timestamptz)',
    'public.task_deadline(date, time)',
    'public.reminder_occurrence_at(date, time, public.reminder_frequency, integer, integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
