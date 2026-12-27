-- Year-in-review aggregate totals. Server-only (service_role) so the client
-- fetches exact sums in one round trip without exposing guest-level rows.
create or replace function public.get_year_in_review_totals(
  p_year integer,
  p_end_date date default null
)
returns table (
  meals_served bigint,
  lunch_bags bigint,
  showers_given bigint,
  laundry_loads bigint,
  bikes_repaired bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start date;
  v_end date;
begin
  if p_year is null or p_year < 2000 or p_year > 3000 then
    raise exception 'Invalid year' using errcode = '22023';
  end if;

  v_start := make_date(p_year, 1, 1);
  v_end := least(
    coalesce(p_end_date, (now() at time zone 'America/Los_Angeles')::date),
    make_date(p_year, 12, 31)
  );

  return query
  select
    (
      coalesce((
        select sum(m.quantity)
        from public.meal_attendance m
        where m.served_on between v_start and v_end
          and m.meal_type <> 'lunch_bag'
      ), 0)
      + coalesce((
        select sum(f.total_meals)
        from public.family_meal_distributions f
        where f.served_on between v_start and v_end
      ), 0)
    )::bigint as meals_served,
    coalesce((
      select sum(m.quantity)
      from public.meal_attendance m
      where m.served_on between v_start and v_end
        and m.meal_type = 'lunch_bag'
    ), 0)::bigint as lunch_bags,
    (
      select count(*)
      from public.shower_reservations s
      where s.scheduled_for between v_start and v_end
        and s.status = 'done'
    )::bigint as showers_given,
    (
      select count(*)
      from public.laundry_bookings l
      where l.scheduled_for between v_start and v_end
        and l.status::text in ('done', 'picked_up', 'offsite_picked_up')
    )::bigint as laundry_loads,
    (
      select count(*)
      from public.bicycle_repairs b
      where b.status = 'done'
        and b.requested_at >= (v_start::timestamp at time zone 'America/Los_Angeles')
        and b.requested_at < ((v_end + 1)::timestamp at time zone 'America/Los_Angeles')
    )::bigint as bikes_repaired;
end;
$$;

revoke all on function public.get_year_in_review_totals(integer, date) from public, anon, authenticated;
grant execute on function public.get_year_in_review_totals(integer, date) to service_role;