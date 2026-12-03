-- =============================================================================
-- MG-OCC · One-time setup: run the notification delivery worker every minute
-- -----------------------------------------------------------------------------
-- Run ONCE in Supabase → SQL Editor, AFTER https://staff.maverickghouse.com is
-- live and CRON_SECRET is set in Vercel. Not a migration on purpose: the
-- secret must never be committed to the repository.
--
-- Replace the two placeholders below, then run the whole script.
-- The secret and URL are stored encrypted in Supabase Vault.
-- =============================================================================

create extension if not exists pg_net;

-- 1) Store the secret + URL in Vault (re-running updates them).
do $$
declare
  v_secret text := 'PASTE_THE_SAME_CRON_SECRET_AS_IN_VERCEL';
  v_url    text := 'https://staff.maverickghouse.com/api/notifications/dispatch';
  v_id     uuid;
begin
  if v_secret like 'PASTE_%' then
    raise exception 'Replace PASTE_THE_SAME_CRON_SECRET_AS_IN_VERCEL with your CRON_SECRET first';
  end if;

  select id into v_id from vault.secrets where name = 'mgocc_cron_secret';
  if v_id is null then
    perform vault.create_secret(v_secret, 'mgocc_cron_secret', 'MG-OCC delivery worker bearer secret');
  else
    perform vault.update_secret(v_id, v_secret);
  end if;

  select id into v_id from vault.secrets where name = 'mgocc_dispatch_url';
  if v_id is null then
    perform vault.create_secret(v_url, 'mgocc_dispatch_url', 'MG-OCC delivery worker URL');
  else
    perform vault.update_secret(v_id, v_url);
  end if;
end;
$$;

-- 2) Schedule the call every minute (replaces an existing job with the same name).
select cron.unschedule('mgocc-notification-delivery')
where exists (select 1 from cron.job where jobname = 'mgocc-notification-delivery');

select cron.schedule(
  'mgocc-notification-delivery',
  '* * * * *',
  $job$
    select net.http_post(
      url     := (select decrypted_secret from vault.decrypted_secrets where name = 'mgocc_dispatch_url'),
      headers := jsonb_build_object(
                   'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mgocc_cron_secret'),
                   'Content-Type', 'application/json'),
      body    := '{}'::jsonb,
      timeout_milliseconds := 25000
    );
  $job$
);

-- 3) Check: the job exists and recent calls succeeded (status_code 200).
select jobname, schedule, active from cron.job where jobname like 'mgocc-%';
-- After a few minutes:
-- select status_code, content, created from net._http_response order by created desc limit 5;
