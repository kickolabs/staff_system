-- =============================================================================
-- MG-OCC · Migration 21 · task_performance: expose the searchable task fields
-- (description, customer_contact) so the task list can search via the view.
-- Columns are appended – the view stays security_invoker (task RLS applies).
-- =============================================================================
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
  end as minutes_late,
  t.description,
  t.customer_contact
from public.tasks t
cross join lateral (select public.task_deadline(t.due_date, t.due_time) as deadline_at) d
left join lateral (
  select ch.deadline_at, ch.result, ch.minutes_late from public.task_completion_history ch
  where ch.task_id = t.id and ch.reopened_at is null
  order by ch.completed_at desc limit 1
) h on true;

grant select on public.task_performance to authenticated;
revoke all on public.task_performance from anon;
