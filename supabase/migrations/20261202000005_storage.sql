-- =============================================================================
-- MG-OCC · Migration 5 · Supabase Storage (plan §18)
-- -----------------------------------------------------------------------------
-- All buckets are PRIVATE. Files are downloaded through short-lived signed
-- URLs. Object path convention: <parent_record_id>/<random>-<file name>
-- Access to a file = access to its parent record (task, financial record,
-- meeting, B2B partner). Only Management can delete files.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('task-attachments', 'task-attachments', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'text/plain', 'text/csv']),
  ('financial-receipts', 'financial-receipts', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('meeting-documents', 'meeting-documents', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
         'text/plain']),
  ('b2b-documents', 'b2b-documents', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('avatars', 'avatars', false, 2097152,
   array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Parent-record access check for a storage object
create or replace function public.can_access_object(p_bucket text, p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parent uuid := public.try_uuid(split_part(p_name, '/', 1));
begin
  if public.is_super_admin() then
    return true;
  end if;
  if v_parent is null or not public.is_active_user() then
    return false;
  end if;
  return case p_bucket
    when 'task-attachments'   then public.can_view_task(v_parent)
    when 'financial-receipts' then public.can_view_financial(v_parent)
    when 'meeting-documents'  then public.can_view_meeting(v_parent)
    when 'b2b-documents'      then public.can_view_partner(v_parent)
    when 'avatars'            then true            -- read: any active staff
    else false
  end;
end;
$$;
revoke all on function public.can_access_object(text, text) from public, anon;
grant execute on function public.can_access_object(text, text) to authenticated;

create policy mgocc_objects_select on storage.objects for select to authenticated
  using (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents', 'avatars')
         and public.can_access_object(bucket_id, name));

create policy mgocc_objects_insert on storage.objects for insert to authenticated
  with check (
    (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents')
     and public.can_access_object(bucket_id, name))
    or (bucket_id = 'avatars'
        and (split_part(name, '/', 1) = auth.uid()::text or public.is_super_admin()))
  );

create policy mgocc_objects_delete on storage.objects for delete to authenticated
  using (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents', 'avatars')
         and public.is_super_admin());
