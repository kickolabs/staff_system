-- =============================================================================
-- MG-OCC · Migration 10 · Fix: employees could not create meetings
-- -----------------------------------------------------------------------------
-- INSERT … RETURNING checks the SELECT policy against the new row. The policy
-- only called can_view_meeting(id), a STABLE function whose snapshot cannot
-- see a row inserted by the same statement → "new row violates row-level
-- security policy" for every non-admin organiser.
-- Fix: check organiser ownership directly on the row first.
-- =============================================================================
drop policy if exists meetings_select on public.meetings;
create policy meetings_select on public.meetings for select to authenticated
  using (
    (select public.is_super_admin())
    or ((select public.is_active_user()) and created_by = (select auth.uid()))
    or public.can_view_meeting(id)
  );
