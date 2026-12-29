-- =============================================================================
-- MG-OCC · Migration 15 · Readable leave wording in permission notifications
-- "Leave: 1.0 day(s)" → "Leave: Full day" (also Half day / 1.5 days / No deduction)
-- =============================================================================
create or replace function public.leave_days_label(p numeric)
returns text
language sql
immutable
as $$
  select case
    when p is null or p = 0 then 'No deduction'
    when p = 0.5 then 'Half day'
    when p = 1 then 'Full day'
    else trim_scale(p)::text || ' days'
  end;
$$;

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
      'Leave: ' || public.leave_days_label(new.leave_days) || E'\n' ||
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
