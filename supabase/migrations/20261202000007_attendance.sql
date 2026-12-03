-- =============================================================================
-- MG-OCC · Migration 7 · Attendance helpers (Phase 6)
-- =============================================================================

-- Management-only view of scheduled background jobs (pg_cron), so the app can
-- show whether missing-attendance monitoring is actually running.
create or replace function public.scheduled_jobs_status()
returns table (jobname text, schedule text, active boolean, last_run_at timestamptz, last_status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query
    select j.jobname::text, j.schedule::text, j.active,
           d.start_time, d.status::text
    from cron.job j
    left join lateral (
      select r.start_time, r.status from cron.job_run_details r
      where r.jobid = j.jobid order by r.start_time desc limit 1
    ) d on true
    where j.jobname like 'mgocc-%';
exception when undefined_table or invalid_schema_name then
  return; -- pg_cron not installed: empty result
end;
$$;
revoke all on function public.scheduled_jobs_status() from public, anon;
grant execute on function public.scheduled_jobs_status() to authenticated;

-- Make sure the monitor is scheduled (idempotent; skipped if pg_cron is absent).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and not exists (select 1 from cron.job where jobname = 'mgocc-missing-attendance') then
    perform cron.schedule('mgocc-missing-attendance', '*/5 * * * *', 'select public.check_missing_attendance();');
  end if;
end;
$$;
