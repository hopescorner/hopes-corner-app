create or replace function public.undo_holiday_check_in(
  p_id uuid, p_year integer, p_expected timestamptz
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations r
  set
    status = case when r.time_slot = 'Waitlist' then 'waitlisted' else 'registered' end,
    checked_in_at = null,
    checked_in_by = null,
    grocery_cards = stats.grocery_cards,
    teen_cards = stats.teen_cards,
    notes = null
  from (
    select
      case when count(*) > 0 then 1 else 0 end as grocery_cards,
      count(*) filter (
        where public.holiday_child_age(c.birthdate, c.age) between 14 and 18
      )::integer as teen_cards
    from public.holiday_children c
    where c.registration_id = p_id
  ) stats
  where r.id = p_id
    and r.event_year = p_year
    and r.status = 'checked_in'
    and (p_expected is null or r.updated_at = p_expected)
  returning r.* into saved;

  if not found then return null; end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.undo_holiday_check_in(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.undo_holiday_check_in(uuid, integer, timestamptz) to service_role;
