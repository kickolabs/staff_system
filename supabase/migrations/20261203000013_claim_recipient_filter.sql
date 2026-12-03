-- =============================================================================
-- MG-OCC · Migration 13 · Optional recipient filter when claiming deliveries
-- Lets tests (and targeted "send test" runs) process ONLY their own rows, so
-- real queued messages are never touched by a test. Production passes NULL.
-- =============================================================================
drop function if exists public.claim_notification_deliveries(public.notification_channel[], integer);

create or replace function public.claim_notification_deliveries(
  p_channels public.notification_channel[],
  p_limit integer default 25,
  p_recipient uuid default null
)
returns setof public.notification_deliveries
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.notification_deliveries
     set status = 'pending'
   where status = 'processing' and updated_at < now() - interval '10 minutes'
     and (p_recipient is null or recipient_profile_id = p_recipient);

  return query
  update public.notification_deliveries d
     set status = 'processing'
   where d.id in (
     select x.id from public.notification_deliveries x
     where x.status = 'pending'
       and x.next_attempt_at <= now()
       and x.channel = any(p_channels)
       and (p_recipient is null or x.recipient_profile_id = p_recipient)
     order by x.next_attempt_at
     limit greatest(1, least(p_limit, 100))
     for update skip locked
   )
  returning d.*;
end;
$$;
revoke all on function public.claim_notification_deliveries(public.notification_channel[], integer, uuid) from public, anon, authenticated;
