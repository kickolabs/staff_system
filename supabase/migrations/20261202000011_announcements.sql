-- =============================================================================
-- MG-OCC · Migration 11 · Scheduled announcements (Phase 9)
-- -----------------------------------------------------------------------------
-- Announcements may have a future publish date (plan §13 "Set announcement
-- dates"). Previously the notification fired immediately on publish, so staff
-- were alerted about something they could not open yet (RLS hides it until
-- publish_at). Now:
--   * publishing with publish_at <= now()  → notify immediately
--   * publishing with a future publish_at  → notified by the 5-minute job
--   * one notification per publication (idempotent dedupe key)
-- =============================================================================

create or replace function public.announce(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a         public.announcements;
  v_targets uuid[];
begin
  select * into a from public.announcements where id = p_id;
  if a.id is null or a.status <> 'published' or a.publish_at > now() then
    return null;
  end if;

  if a.audience = 'all' then
    select array_agg(id) into v_targets from public.profiles where status = 'active';
  else
    select array_agg(t.profile_id) into v_targets
    from public.announcement_targets t
    join public.profiles p on p.id = t.profile_id and p.status = 'active'
    where t.announcement_id = a.id;
  end if;
  if v_targets is null then
    return null;
  end if;

  return public.emit_notification_event(
    'announcement.published',
    'announcement:' || a.id || ':' || extract(epoch from coalesce(a.published_at, a.publish_at)),
    'announcement', a.created_by,
    'Staff announcement: ' || a.title,
    left(a.body, 280),
    '/news/' || a.id,
    '{}'::jsonb,
    v_targets
  );
end;
$$;
revoke all on function public.announce(uuid) from public, anon, authenticated;

create or replace function public.notify_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' then
    perform public.announce(new.id); -- no-op until publish_at has arrived
  end if;
  return new;
end;
$$;

create or replace function public.publish_due_announcements()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select id from public.announcements
    where status = 'published' and publish_at <= now() and publish_at > now() - interval '3 days'
  loop
    if public.announce(r.id) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.publish_due_announcements() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and not exists (select 1 from cron.job where jobname = 'mgocc-scheduled-announcements') then
    perform cron.schedule('mgocc-scheduled-announcements', '*/5 * * * *', 'select public.publish_due_announcements();');
  end if;
end;
$$;

-- Unread announcement count for the "Staff News" indicator.
create or replace function public.unread_announcement_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.announcements a
  where a.status = 'published'
    and a.publish_at <= now()
    and not exists (
      select 1 from public.announcement_reads r
      where r.announcement_id = a.id and r.profile_id = auth.uid()
    );
$$;
revoke all on function public.unread_announcement_count() from public, anon;
grant execute on function public.unread_announcement_count() to authenticated;
