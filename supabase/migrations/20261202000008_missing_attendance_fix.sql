-- =============================================================================
-- MG-OCC · Migration 8 · Fix missing check-in alerts
-- -----------------------------------------------------------------------------
-- Bug: alerts were tied to fixed time slots after the alert time (slot 0–2).
-- If the monitor first ran after those slots (e.g. scheduled mid-day, or a
-- missed run) NO alert was ever sent that day.
-- Fix: send the first alert as soon as the check-in is overdue, then at most
-- two reminders, each at least `reminder_interval_minutes` after the previous
-- alert. Still idempotent (unique dedupe keys) and never marks anyone absent.
-- =============================================================================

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

  if not (extract(isodow from v_today)::smallint = any(s.working_days)) then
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
