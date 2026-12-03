-- =============================================================================
-- MG-OCC · Migration 6 · Dashboard aggregates (Phase 4)
-- SECURITY INVOKER: Row Level Security applies, so employees only ever count
-- their own / assigned rows while Management counts the whole organisation.
-- =============================================================================

create or replace function public.task_status_counts()
returns table (assigned_to uuid, status public.task_status, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.assigned_to, t.status, count(*)::bigint
  from public.tasks t
  group by t.assigned_to, t.status;
$$;

create or replace function public.finance_status_counts()
returns table (employee_id uuid, status public.finance_status, total bigint, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select f.employee_id, f.status, count(*)::bigint, coalesce(sum(f.amount), 0)
  from public.financial_records f
  group by f.employee_id, f.status;
$$;

revoke all on function public.task_status_counts() from public, anon;
revoke all on function public.finance_status_counts() from public, anon;
grant execute on function public.task_status_counts() to authenticated;
grant execute on function public.finance_status_counts() to authenticated;

-- org_today() is used by the dashboards to know "today" in the org timezone.
revoke all on function public.org_today() from public, anon;
grant execute on function public.org_today() to authenticated;
