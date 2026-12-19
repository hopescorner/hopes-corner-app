-- Record which store each gift card is for. Grocery cards ($50) are Walmart,
-- Target or Safeway. Teen cards ($25) are Target or Walmart. The store is
-- optional so a card can still be saved when staff skip the choice.
alter table public.holiday_gift_cards add column if not exists brand text;
alter table public.holiday_gift_cards drop constraint if exists holiday_gift_cards_brand_check;
alter table public.holiday_gift_cards add constraint holiday_gift_cards_brand_check check (
  brand is null
  or (kind = 'grocery' and brand in ('walmart', 'target', 'safeway'))
  or (kind = 'teen' and brand in ('walmart', 'target'))
);

-- One function, with optional store lists, so callers that send only serials
-- keep working. Two overloads would make that call ambiguous.
drop function if exists public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[]);

create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[],
  p_grocery_brands text[] default null, p_teen_brands text[] default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations
  set status = 'checked_in', grocery_cards = p_grocery, teen_cards = p_teen, notes = p_notes,
      checked_in_at = case when p_editing then checked_in_at else now() end,
      checked_in_by = case when p_editing then checked_in_by else p_staff end
  where id = p_id and event_year = p_year
    and (updated_at = p_expected or (not p_editing and p_expected is null))
    and (case when p_editing then status = 'checked_in' else status in ('registered','waitlisted') end)
  returning * into saved;
  if not found then return null; end if;

  if p_grocery_numbers is null or p_teen_numbers is null then
    -- Old clients without serial fields must never erase an existing assignment.
    if exists (select from public.holiday_gift_cards where registration_id = p_id) then
      raise exception 'Reopen the check-in to review its cards' using errcode = '40001';
    end if;
  else
    if cardinality(p_grocery_numbers) > p_grocery or cardinality(p_teen_numbers) > p_teen then
      raise exception 'Too many card numbers' using errcode = '23514';
    end if;
    delete from public.holiday_gift_cards where registration_id = p_id;
    -- A missing store list or entry leaves that card's store empty.
    insert into public.holiday_gift_cards(registration_id, kind, serial, position, brand)
      select p_id, 'grocery', number, n, p_grocery_brands[n::integer]
      from unnest(p_grocery_numbers) with ordinality as cards(number, n)
      union all
      select p_id, 'teen', number, n, p_teen_brands[n::integer]
      from unnest(p_teen_numbers) with ordinality as cards(number, n);
  end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[]) to service_role;
