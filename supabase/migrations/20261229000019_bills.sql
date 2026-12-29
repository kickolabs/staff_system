-- =============================================================================
-- MG-OCC · Migration 19 · Bills & recurring payments (Enhancement E)
-- Tracking only: MG-OCC never initiates payments or accesses bank accounts.
-- =============================================================================

create type public.bill_category as enum (
  'airtel_mobile', 'airtel_internet', 'wifi', 'broadband', 'software_subscription',
  'domain_renewal', 'hosting', 'office_expense', 'other'
);
create type public.bill_frequency as enum ('once', 'monthly', 'quarterly', 'half_yearly', 'yearly', 'custom');
-- Stored state of the CURRENT cycle. Upcoming / Due / Overdue are derived from the due date.
create type public.bill_cycle_status as enum ('unpaid', 'pending_verification', 'paid');
create type public.bill_payment_status as enum ('paid', 'pending_verification', 'rejected');

create table public.bill_records (
  id                     uuid primary key default gen_random_uuid(),
  bill_name              text not null check (char_length(bill_name) between 2 and 200),
  provider_name          text check (provider_name is null or char_length(provider_name) <= 200),
  category               public.bill_category not null default 'other',
  account_number         text check (account_number is null or char_length(account_number) <= 100),
  amount                 numeric(12,2) not null check (amount > 0),
  currency               char(3) not null default 'INR',
  billing_date           date,
  due_date               date not null,
  frequency              public.bill_frequency not null default 'monthly',
  custom_interval_months integer check (custom_interval_months is null or custom_interval_months between 1 and 36),
  anchor_due_date        date not null,                -- first due date; later cycles keep its day of month
  billing_lead_days      integer not null default 0 check (billing_lead_days between 0 and 365),
  cycle_index            integer not null default 0,
  payment_method         public.payment_method,
  reference_number       text check (reference_number is null or char_length(reference_number) <= 100),
  assigned_to            uuid references public.profiles(id) on delete set null,
  remarks                text check (remarks is null or char_length(remarks) <= 2000),
  reminder_days_before   integer not null default 3 check (reminder_days_before between 0 and 60),
  cycle_status           public.bill_cycle_status not null default 'unpaid',
  is_active              boolean not null default true,
  created_by             uuid not null references public.profiles(id) on delete restrict,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint bill_custom_interval check (frequency <> 'custom' or custom_interval_months is not null),
  constraint bill_billing_before_due check (billing_date is null or billing_date <= due_date)
);
create index idx_bills_due on public.bill_records (due_date) where is_active;
create index idx_bills_assigned on public.bill_records (assigned_to);

create table public.bill_payment_history (
  id               uuid primary key default gen_random_uuid(),
  bill_id          uuid not null references public.bill_records(id) on delete cascade,
  cycle_index      integer not null,
  cycle_due_date   date not null,
  amount_paid      numeric(12,2) not null check (amount_paid > 0),
  paid_on          date not null,
  payment_method   public.payment_method,
  reference_number text check (reference_number is null or char_length(reference_number) <= 100),
  remarks          text check (remarks is null or char_length(remarks) <= 2000),
  status           public.bill_payment_status not null,
  recorded_by      uuid references public.profiles(id) on delete set null,
  verified_by      uuid references public.profiles(id) on delete set null,
  verified_at      timestamptz,
  review_remarks   text check (review_remarks is null or char_length(review_remarks) <= 2000),
  created_at       timestamptz not null default now()
);
create index idx_bill_payments_bill on public.bill_payment_history (bill_id, created_at desc);

create table public.bill_attachments (
  id           uuid primary key default gen_random_uuid(),
  bill_id      uuid not null references public.bill_records(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) <= 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_bill_attachments_bill on public.bill_attachments (bill_id);

create trigger trg_bills_updated before update on public.bill_records
  for each row execute function public.set_updated_at();
create trigger trg_bills_audit after insert or update or delete on public.bill_records
  for each row execute function public.write_audit_log();
create trigger trg_bill_payments_audit after insert or update on public.bill_payment_history
  for each row execute function public.write_audit_log();
create trigger trg_bill_attachments_owner before insert on public.bill_attachments
  for each row execute function public.set_uploaded_by();

/** Due date of cycle n (keeps the anchor's day of month: 31 Jan → 28 Feb → 31 Mar). */
create or replace function public.bill_cycle_due(p_anchor date, p_freq public.bill_frequency, p_custom integer, p_n integer)
returns date
language sql
immutable
as $$
  select case p_freq
    when 'once'        then p_anchor
    when 'monthly'     then (p_anchor + make_interval(months => p_n))::date
    when 'quarterly'   then (p_anchor + make_interval(months => 3 * p_n))::date
    when 'half_yearly' then (p_anchor + make_interval(months => 6 * p_n))::date
    when 'yearly'      then (p_anchor + make_interval(years => p_n))::date
    when 'custom'      then (p_anchor + make_interval(months => coalesce(p_custom, 1) * p_n))::date
  end;
$$;

create or replace function public.guard_bill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    new.anchor_due_date := new.due_date;
    new.cycle_index := 0;
    new.cycle_status := 'unpaid';
  elsif new.due_date is distinct from old.due_date and new.cycle_index = old.cycle_index then
    -- Management edited the due date by hand: it becomes the new schedule anchor.
    new.anchor_due_date := new.due_date;
    new.cycle_index := 0;
  end if;
  new.billing_lead_days := case when new.billing_date is null then 0 else greatest(0, new.due_date - new.billing_date) end;
  return new;
end;
$$;
create trigger trg_bills_guard before insert or update on public.bill_records
  for each row execute function public.guard_bill();

create or replace function public.can_view_bill(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.bill_records b where b.id = p_id and b.assigned_to = auth.uid()
  ));
$$;
grant execute on function public.can_view_bill(uuid) to authenticated;

/** Moves a recurring bill to its next cycle (or closes a one-time bill). */
create or replace function public.advance_bill(p_bill uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.bill_records;
  v_due date;
begin
  select * into b from public.bill_records where id = p_bill for update;
  if b.frequency = 'once' then
    update public.bill_records set cycle_status = 'paid', is_active = false where id = p_bill;
    return;
  end if;
  v_due := public.bill_cycle_due(b.anchor_due_date, b.frequency, b.custom_interval_months, b.cycle_index + 1);
  update public.bill_records set
    cycle_index  = b.cycle_index + 1,
    due_date     = v_due,
    billing_date = case when b.billing_date is null then null else v_due - b.billing_lead_days end,
    cycle_status = 'unpaid'
  where id = p_bill;
end;
$$;
revoke all on function public.advance_bill(uuid) from public, anon, authenticated;

/**
 * Records a payment for the bill's current cycle.
 *  Management          → Paid (next cycle generated)
 *  assigned employee   → Pending Verification (Management confirms or rejects)
 */
create or replace function public.record_bill_payment(
  p_bill uuid, p_amount numeric, p_paid_on date, p_method public.payment_method, p_reference text, p_remarks text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  b        public.bill_records;
  v_admin  boolean := public.is_super_admin();
  v_status public.bill_payment_status;
  v_id     uuid;
begin
  select * into b from public.bill_records where id = p_bill for update;
  if b.id is null or not public.can_view_bill(p_bill) then
    raise exception 'Bill not found' using errcode = '42501';
  end if;
  if not b.is_active then
    raise exception 'This bill is closed' using errcode = 'P0001';
  end if;
  if b.cycle_status = 'pending_verification' then
    raise exception 'A payment for this bill is already waiting for verification' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter the amount paid' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > public.org_today() then
    raise exception 'Payment date cannot be in the future' using errcode = '22023';
  end if;

  v_status := case when v_admin then 'paid' else 'pending_verification' end;
  insert into public.bill_payment_history (bill_id, cycle_index, cycle_due_date, amount_paid, paid_on, payment_method,
    reference_number, remarks, status, recorded_by, verified_by, verified_at)
  values (b.id, b.cycle_index, b.due_date, p_amount, p_paid_on, p_method, nullif(trim(p_reference), ''), nullif(trim(p_remarks), ''),
    v_status, auth.uid(), case when v_admin then auth.uid() end, case when v_admin then now() end)
  returning id into v_id;

  if v_admin then
    perform public.advance_bill(b.id);
  else
    update public.bill_records set cycle_status = 'pending_verification' where id = b.id;
  end if;

  perform public.emit_notification_event(
    case when v_admin then 'bill.paid' else 'bill.pending_verification' end,
    'bill_payment:' || v_id, 'bill', auth.uid(),
    case when v_admin then 'MG-OCC – BILL PAID' else 'MG-OCC – BILL PAYMENT TO VERIFY' end,
    'Bill: ' || b.bill_name || coalesce(' (' || b.provider_name || ')', '') || E'\n' ||
    'Amount: ' || b.currency || ' ' || to_char(p_amount, 'FM99,99,99,990.00') || E'\n' ||
    'Due Date: ' || to_char(b.due_date, 'DD-Mon-YYYY') || E'\n' ||
    'Paid On: ' || to_char(p_paid_on, 'DD-Mon-YYYY') || E'\n' ||
    'Recorded By: ' || public.profile_name(auth.uid()) || E'\n' ||
    case when v_admin then 'Status: Paid' else 'Action Required: Verify payment' end,
    '/finance/bills/' || b.id, '{}'::jsonb, null);
  return v_id;
end;
$$;
revoke all on function public.record_bill_payment(uuid, numeric, date, public.payment_method, text, text) from public, anon;
grant execute on function public.record_bill_payment(uuid, numeric, date, public.payment_method, text, text) to authenticated;

/** Management confirms (→ Paid, next cycle) or rejects (→ unpaid again) a recorded payment. */
create or replace function public.verify_bill_payment(p_payment uuid, p_approve boolean, p_remarks text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.bill_payment_history;
  b public.bill_records;
begin
  if not public.is_super_admin() then
    raise exception 'Only Management can verify payments' using errcode = '42501';
  end if;
  select * into p from public.bill_payment_history where id = p_payment for update;
  if p.id is null or p.status <> 'pending_verification' then
    raise exception 'This payment is not waiting for verification' using errcode = 'P0001';
  end if;
  if not p_approve and nullif(trim(p_remarks), '') is null then
    raise exception 'Please give a reason when rejecting' using errcode = '22023';
  end if;
  select * into b from public.bill_records where id = p.bill_id;

  update public.bill_payment_history
     set status = case when p_approve then 'paid'::public.bill_payment_status else 'rejected' end,
         verified_by = auth.uid(), verified_at = now(), review_remarks = nullif(trim(p_remarks), '')
   where id = p.id;

  if p_approve then
    perform public.advance_bill(b.id);
  else
    update public.bill_records set cycle_status = 'unpaid' where id = b.id;
    if p.recorded_by is not null then
      perform public.emit_notification_event(
        'bill.payment_rejected', 'bill_payment_rejected:' || p.id, 'bill', auth.uid(),
        'Bill payment not verified: ' || b.bill_name,
        'Reason: ' || trim(p_remarks), '/finance/bills/' || b.id, '{}'::jsonb, array[p.recorded_by]);
    end if;
  end if;
end;
$$;
revoke all on function public.verify_bill_payment(uuid, boolean, text) from public, anon;
grant execute on function public.verify_bill_payment(uuid, boolean, text) to authenticated;

/**
 * Bill reminders (pg_cron every 30 min) to Management and the assigned
 * employee: upcoming (N days before), due today, overdue (once per day until
 * paid), and payments waiting for verification for over a day.
 */
create or replace function public.check_bill_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.org_today();
  b       record;
  v_kind  text;
  v_key   text;
  v_to    uuid[];
  n       integer := 0;
begin
  for b in
    select * from public.bill_records where is_active and cycle_status <> 'paid'
  loop
    v_kind := null;
    if b.cycle_status = 'pending_verification' then
      if exists (select 1 from public.bill_payment_history h where h.bill_id = b.id and h.status = 'pending_verification'
                 and h.created_at < now() - interval '1 day') then
        v_kind := 'verification'; v_key := 'bill_verify:' || b.id || ':' || b.cycle_index || ':' || v_today;
      end if;
    elsif b.due_date < v_today then
      v_kind := 'overdue'; v_key := 'bill_overdue:' || b.id || ':' || b.due_date || ':' || v_today;
    elsif b.due_date = v_today then
      v_kind := 'due'; v_key := 'bill_due:' || b.id || ':' || b.due_date;
    elsif b.due_date <= v_today + b.reminder_days_before then
      v_kind := 'upcoming'; v_key := 'bill_upcoming:' || b.id || ':' || b.due_date;
    end if;
    continue when v_kind is null;

    select array_agg(distinct x) into v_to from (
      select p.id as x from public.profiles p where p.role = 'super_admin' and p.status = 'active'
      union select b.assigned_to where b.assigned_to is not null and v_kind <> 'verification'
    ) t;
    if v_to is null then continue; end if;

    if public.emit_notification_event(
      'bill.' || v_kind, v_key, 'bill', null,
      case v_kind
        when 'upcoming' then 'MG-OCC – BILL DUE SOON'
        when 'due' then 'MG-OCC – BILL DUE TODAY'
        when 'overdue' then 'MG-OCC – BILL OVERDUE'
        else 'MG-OCC – PAYMENT AWAITING VERIFICATION' end,
      b.bill_name || coalesce(' (' || b.provider_name || ')', '') || E'\n' ||
      'Amount: ' || b.currency || ' ' || to_char(b.amount, 'FM99,99,99,990.00') || E'\n' ||
      'Due Date: ' || to_char(b.due_date, 'DD-Mon-YYYY') || E'\n' ||
      'Status: ' || case v_kind when 'upcoming' then 'Upcoming' when 'due' then 'Due today'
                                when 'overdue' then 'Overdue by ' || (v_today - b.due_date) || ' day(s)'
                                else 'Pending verification' end,
      '/finance/bills/' || b.id, '{}'::jsonb, v_to
    ) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.check_bill_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS (bills: Management full access; assigned employee read-only)
-- ---------------------------------------------------------------------------
alter table public.bill_records enable row level security;
alter table public.bill_payment_history enable row level security;
alter table public.bill_attachments enable row level security;

create policy bills_select on public.bill_records for select to authenticated
  using ((select public.is_super_admin()) or ((select public.is_active_user()) and assigned_to = (select auth.uid())));
create policy bills_admin on public.bill_records for all to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

-- Payments are written only through record_bill_payment / verify_bill_payment.
create policy bill_payments_select on public.bill_payment_history for select to authenticated
  using (public.can_view_bill(bill_id));

create policy bill_attachments_select on public.bill_attachments for select to authenticated
  using (public.can_view_bill(bill_id));
create policy bill_attachments_insert on public.bill_attachments for insert to authenticated
  with check (public.can_view_bill(bill_id));
create policy bill_attachments_delete on public.bill_attachments for delete to authenticated
  using ((select public.is_super_admin()));
revoke all on public.bill_records, public.bill_payment_history, public.bill_attachments from anon;

-- ---------------------------------------------------------------------------
-- Private storage bucket for invoices
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bill-invoices', 'bill-invoices', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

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
    when 'bill-invoices'      then public.can_view_bill(v_parent)
    when 'avatars'            then true
    else false
  end;
end;
$$;

drop policy if exists mgocc_objects_select on storage.objects;
drop policy if exists mgocc_objects_insert on storage.objects;
drop policy if exists mgocc_objects_delete on storage.objects;
create policy mgocc_objects_select on storage.objects for select to authenticated
  using (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents', 'bill-invoices', 'avatars')
         and public.can_access_object(bucket_id, name));
create policy mgocc_objects_insert on storage.objects for insert to authenticated
  with check (
    (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents', 'bill-invoices')
     and public.can_access_object(bucket_id, name))
    or (bucket_id = 'avatars' and (split_part(name, '/', 1) = auth.uid()::text or public.is_super_admin()))
  );
create policy mgocc_objects_delete on storage.objects for delete to authenticated
  using (bucket_id in ('task-attachments', 'financial-receipts', 'meeting-documents', 'b2b-documents', 'bill-invoices', 'avatars')
         and public.is_super_admin());

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and not exists (select 1 from cron.job where jobname = 'mgocc-bill-reminders') then
    perform cron.schedule('mgocc-bill-reminders', '*/30 * * * *', 'select public.check_bill_reminders();');
  end if;
end;
$$;
