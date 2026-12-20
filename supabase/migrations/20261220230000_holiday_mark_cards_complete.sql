begin;

alter table public.holiday_registrations
  add column if not exists cards_completed boolean not null default false;

drop function if exists public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb);

create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[],
  p_grocery_brands text[] default null, p_teen_brands text[] default null,
  p_grocery_custom jsonb default null, p_teen_custom jsonb default null,
  p_cards_completed boolean default null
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
      cards_completed = case
        when p_cards_completed is not null then p_cards_completed
        when p_editing then cards_completed
        else false
      end,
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

revoke all on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb, boolean) to service_role;

create or replace function public.set_holiday_cards_completed(
  p_id uuid, p_year integer, p_expected timestamptz, p_completed boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations
  set cards_completed = coalesce(p_completed, false)
  where id = p_id
    and event_year = p_year
    and status = 'checked_in'
    and (p_expected is null or updated_at = p_expected)
  returning * into saved;

  if not found then return null; end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean) to service_role;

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
    grocery_cards = case when r.time_slot = 'Waitlist' then 0 else stats.grocery_cards end,
    teen_cards = case when r.time_slot = 'Waitlist' then 0 else stats.teen_cards end,
    cards_completed = false,
    notes = null
  from (
    select
      case when count(*) > 0 then 1 else 0 end as grocery_cards,
      coalesce(sum(
        case
          when public.holiday_child_age(c.birthdate, c.age) between 15 and 18 then 2
          when public.holiday_child_age(c.birthdate, c.age) between 13 and 14 then 1
          else 0
        end
      ), 0)::integer as teen_cards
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

commit;
