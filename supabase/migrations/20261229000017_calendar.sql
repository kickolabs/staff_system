-- =============================================================================
-- MG-OCC · Migration 17 · Calendar & Google Meet (Enhancement C)
-- Extends the EXISTING meetings table – no second meeting system.
-- =============================================================================

alter table public.meetings
  add column if not exists platform text not null default 'in_person'
    check (platform in ('in_person', 'google_meet', 'zoom', 'teams', 'phone', 'other')),
  add column if not exists google_event_id text check (google_event_id is null or char_length(google_event_id) <= 1024);

-- Existing meetings with a link: classify by URL.
update public.meetings set platform = case
  when meeting_link ilike 'https://meet.google.com/%' then 'google_meet'
  when meeting_link ilike '%zoom.us/%' then 'zoom'
  when meeting_link ilike '%teams.microsoft.com/%' or meeting_link ilike '%teams.live.com/%' then 'teams'
  else 'other' end
where meeting_link is not null and platform = 'in_person';

create index if not exists idx_meeting_participants_meeting on public.meeting_participants (meeting_id);

/**
 * Scheduling conflicts: active meetings on the same date whose time overlaps
 * and that share at least one of the given people. The title is shown only
 * when the caller may view that meeting; otherwise "Another meeting".
 */
create or replace function public.meeting_conflicts(
  p_date date, p_start time, p_end time, p_participants uuid[], p_exclude uuid default null
)
returns table (meeting_id uuid, title text, start_time time, end_time time, profile_id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query
    select m.id,
           case when public.can_view_meeting(m.id) then m.title else 'Another meeting' end,
           m.start_time, m.end_time, mp.profile_id, p.full_name
    from public.meetings m
    join public.meeting_participants mp on mp.meeting_id = m.id
    join public.profiles p on p.id = mp.profile_id
    where m.meeting_date = p_date
      and m.status in ('scheduled', 'in_progress')
      and m.start_time < p_end and m.end_time > p_start
      and (p_exclude is null or m.id <> p_exclude)
      and mp.profile_id = any(p_participants)
    order by m.start_time, p.full_name;
end;
$$;
revoke all on function public.meeting_conflicts(date, time, time, uuid[], uuid) from public, anon;
grant execute on function public.meeting_conflicts(date, time, time, uuid[], uuid) to authenticated;
