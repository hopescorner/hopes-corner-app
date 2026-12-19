begin;

update public.holiday_registrations r
set
  grocery_cards = coalesce(c.grocery_count, 0),
  teen_cards = coalesce(c.teen_count, 0)
from (
  select
    reg.id,
    count(*) filter (where gc.kind = 'grocery')::integer as grocery_count,
    count(*) filter (where gc.kind = 'teen')::integer as teen_count
  from public.holiday_registrations reg
  left join public.holiday_gift_cards gc on gc.registration_id = reg.id
  where reg.status = 'checked_in'
  group by reg.id
) c
where r.id = c.id
  and (r.grocery_cards <> coalesce(c.grocery_count, 0) or r.teen_cards <> coalesce(c.teen_count, 0));

create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[],
  p_grocery_brands text[] default null, p_teen_brands text[] default null,
  p_grocery_custom jsonb default null, p_teen_custom jsonb default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
  v_grocery integer := case when p_grocery_numbers is null or p_teen_numbers is null then 0 else cardinality(p_grocery_numbers) end;
  v_teen integer := case when p_grocery_numbers is null or p_teen_numbers is null then 0 else cardinality(p_teen_numbers) end;
begin
  update public.holiday_registrations
  set status = 'checked_in',
      grocery_cards = v_grocery,
      teen_cards = v_teen,
      notes = p_notes,
      checked_in_at = case when p_editing then checked_in_at else now() end,
      checked_in_by = case when p_editing then checked_in_by else p_staff end
  where id = p_id and event_year = p_year
    and (updated_at = p_expected or (not p_editing and p_expected is null))
    and (case when p_editing then status = 'checked_in' else status in ('registered','waitlisted') end)
  returning * into saved;
  if not found then return null; end if;

  if p_grocery_numbers is null or p_teen_numbers is null then
    if exists (select from public.holiday_gift_cards where registration_id = p_id) then
      raise exception 'Reopen the check-in to review its cards' using errcode = '40001';
    end if;
  else
    if (p_grocery is not null and v_grocery > p_grocery)
      or (p_teen is not null and v_teen > p_teen) then
      raise exception 'Too many card numbers' using errcode = '23514';
    end if;
    delete from public.holiday_gift_cards where registration_id = p_id;
    insert into public.holiday_gift_cards(registration_id, kind, serial, position, brand, brand_name, amount)
      select p_id, 'grocery', number, n, p_grocery_brands[n::integer],
        p_grocery_custom->(n::integer - 1)->>'name', (p_grocery_custom->(n::integer - 1)->>'amount')::integer
      from unnest(p_grocery_numbers) with ordinality as cards(number, n)
      union all
      select p_id, 'teen', number, n, p_teen_brands[n::integer],
        p_teen_custom->(n::integer - 1)->>'name', (p_teen_custom->(n::integer - 1)->>'amount')::integer
      from unnest(p_teen_numbers) with ordinality as cards(number, n);
  end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb) to service_role;

commit;
