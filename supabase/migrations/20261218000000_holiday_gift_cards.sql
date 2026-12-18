
-- Staff-only serials. A card can belong to only one family, even across
-- concurrent check-ins at different stations. Preserve leading zeroes.
create table if not exists public.holiday_gift_cards (
  registration_id uuid not null references public.holiday_registrations(id) on delete cascade,
  kind text not null check (kind in ('grocery', 'teen')),
  serial text not null check (serial ~ '^[A-Za-z0-9-]{4,80}$'),
  position integer not null check (position between 1 and 100),
  primary key (registration_id, kind, position)
);
create unique index if not exists holiday_card_serial_unique
  on public.holiday_gift_cards (upper(replace(serial, '-', '')));

alter table public.holiday_gift_cards enable row level security;
alter table public.holiday_gift_cards force row level security;
revoke all on public.holiday_gift_cards from public, anon, authenticated;
grant select, insert, delete on public.holiday_gift_cards to service_role;

create or replace function public.clear_holiday_cards_on_undo()
returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.holiday_gift_cards where registration_id = old.id;
  return new;
end;
$$;

drop trigger if exists holiday_cards_undo on public.holiday_registrations;
create trigger holiday_cards_undo after update of status on public.holiday_registrations
for each row when (old.status = 'checked_in' and new.status <> 'checked_in')
execute function public.clear_holiday_cards_on_undo();

-- The registration update locks the family and checks the reviewed version.
-- A duplicate serial rolls back the entire save, including a replacement list.
create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[]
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
    insert into public.holiday_gift_cards(registration_id, kind, serial, position)
      select p_id, 'grocery', number, n from unnest(p_grocery_numbers) with ordinality as cards(number, n)
      union all
      select p_id, 'teen', number, n from unnest(p_teen_numbers) with ordinality as cards(number, n);
  end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[]) from public, anon, authenticated;
grant execute on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[]) to service_role;
