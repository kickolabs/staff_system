-- =============================================================================
-- MG-OCC · Migration 12 · Notification delivery worker support (plan §15.13–16)
-- =============================================================================

-- Claim a batch of due deliveries for the configured channels.
-- FOR UPDATE SKIP LOCKED: concurrent workers never take the same row, so a
-- message is never sent twice. Rows stuck in "processing" (worker crashed)
-- are released after 10 minutes. Channels without credentials are never
-- claimed – their rows simply stay "pending".
create or replace function public.claim_notification_deliveries(
  p_channels public.notification_channel[],
  p_limit integer default 25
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
   where status = 'processing' and updated_at < now() - interval '10 minutes';

  return query
  update public.notification_deliveries d
     set status = 'processing'
   where d.id in (
     select x.id from public.notification_deliveries x
     where x.status = 'pending'
       and x.next_attempt_at <= now()
       and x.channel = any(p_channels)
     order by x.next_attempt_at
     limit greatest(1, least(p_limit, 100))
     for update skip locked
   )
  returning d.*;
end;
$$;
revoke all on function public.claim_notification_deliveries(public.notification_channel[], integer) from public, anon, authenticated;

-- After a permanent failure: queue the next enabled channel for the same
-- event + recipient (priority WhatsApp → Push → SMS → Email). Idempotent via
-- the unique (event_id, recipient_profile_id, channel) constraint.
create or replace function public.queue_fallback_delivery(p_delivery_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  d      public.notification_deliveries;
  np     public.notification_preferences;
  ch     public.notification_channel;
  v_addr text;
  v_id   uuid;
begin
  select * into d from public.notification_deliveries where id = p_delivery_id;
  if d.id is null or d.recipient_profile_id is null then return null; end if;
  select * into np from public.notification_preferences where profile_id = d.recipient_profile_id;
  if np.id is null or np.send_to_all_channels then return null; end if; -- all channels already queued

  foreach ch in array array['whatsapp', 'push', 'sms', 'email']::public.notification_channel[] loop
    continue when exists (
      select 1 from public.notification_deliveries
      where event_id = d.event_id and recipient_profile_id = d.recipient_profile_id and channel = ch
    );
    v_addr := case ch
      when 'whatsapp' then case when np.whatsapp_enabled then np.whatsapp_number end
      when 'push'     then case when np.push_enabled then '' end
      when 'sms'      then case when np.sms_enabled then np.mobile_number end
      when 'email'    then case when np.email_enabled then np.email end
    end;
    continue when v_addr is null;
    insert into public.notification_deliveries (
      event_id, notification_id, recipient_profile_id, employee_id, recipient_address, channel, message
    ) values (
      d.event_id, d.notification_id, d.recipient_profile_id, d.employee_id, nullif(v_addr, ''), ch, d.message
    )
    on conflict do nothing
    returning id into v_id;
    return v_id;
  end loop;
  return null;
end;
$$;
revoke all on function public.queue_fallback_delivery(uuid) from public, anon, authenticated;

create index if not exists idx_push_subscriptions_profile_platform on public.push_subscriptions (profile_id, platform);
