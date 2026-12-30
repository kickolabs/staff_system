-- Fix: possible_company_holidays compared a smallint with the working-days
-- array through a scalar subquery (smallint = smallint[]). Read the array once.
create or replace function public.possible_company_holidays(p_from date, p_to date)
returns table (day date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_wd smallint[];
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then
    raise exception 'Choose a range of up to 100 days' using errcode = '22023';
  end if;
  select s.working_days into v_wd from public.org_settings s limit 1;
  return query
  select g.d::date
  from generate_series(p_from, least(p_to, public.org_today() - 1), interval '1 day') g(d)
  where extract(isodow from g.d)::smallint = any (v_wd)
    and not exists (select 1 from public.company_holidays ch where ch.holiday_date = g.d::date and ch.status in ('holiday', 'dismissed'))
    and not exists (select 1 from public.attendance a where a.work_date = g.d::date and a.check_in_at is not null)
    and exists (
      select 1 from public.profiles p
      where p.role = 'employee' and p.status = 'active'
        and (p.joining_date is null or p.joining_date <= g.d::date)
        and exists (select 1 from public.employee_salary_history h where h.employee_id = p.id and h.salary_effective_date <= g.d::date))
  order by 1;
end;
$$;
revoke all on function public.possible_company_holidays(date, date) from public, anon;
grant execute on function public.possible_company_holidays(date, date) to authenticated;
