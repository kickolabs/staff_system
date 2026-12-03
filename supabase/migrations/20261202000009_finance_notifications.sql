-- =============================================================================
-- MG-OCC · Migration 9 · Accurate financial notifications
-- A record saved as Pending (draft) was announced as "Financial Record
-- Submitted". Drafts now get their own event; submission is still notified
-- when the record is submitted (on insert or later).
-- =============================================================================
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
  v_action   text := 'Action Required: Management Review';
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      v_type := 'finance.created'; v_activity := 'Financial Record Saved as Pending (not yet submitted)';
      v_action := 'No action required yet';
    else
      v_type := 'finance.submitted'; v_activity := 'Financial Record Submitted';
    end if;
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
    v_action,
    '/finance/' || new.id,
    jsonb_build_object('financial_record_id', new.id)
  );
  return new;
end;
$$;
