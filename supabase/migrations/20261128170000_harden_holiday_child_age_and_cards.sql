-- Harden holiday child age enforcement and backfill pending teen gift card counts.
--
-- 1. Anchor public.holiday_child_age() default reference date to the Pacific
--    service day (America/Los_Angeles) instead of UTC current_date so evening
--    registrations in California never drift across midnight UTC.
-- 2. Enforce age (from birthdate when present) and age_group (from age) in a
--    BEFORE INSERT OR UPDATE trigger on public.holiday_children so no write
--    path can ever persist age = 0 for an older child or a mismatched age_group.
-- 3. Reconcile any remaining holiday_children rows and recompute teen_cards /
--    grocery_cards on pending ('registered') registrations whose children
--    previously had stored age = 0 (checked-in rows are untouched).

create or replace function public.holiday_child_age(
  p_birthdate date,
  p_fallback_age integer,
  p_reference_date date default (now() at time zone 'America/Los_Angeles')::date
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_birthdate is not null then
      greatest(0, extract(year from age(p_reference_date, p_birthdate))::integer)
    else p_fallback_age
  end;
$$;

revoke all on function public.holiday_child_age(date, integer, date) from public, anon, authenticated;
grant execute on function public.holiday_child_age(date, integer, date) to service_role;

create or replace function public.sync_holiday_child_age_and_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_computed_age integer;
begin
  if new.birthdate is not null then
    v_computed_age := public.holiday_child_age(new.birthdate, new.age);
    if tg_op = 'INSERT' or new.birthdate is distinct from old.birthdate then
      new.age := v_computed_age;
    elsif (new.age is null or new.age = 0) and v_computed_age between 0 and 18 then
      new.age := v_computed_age;
    end if;
  end if;

  if new.age is not null and new.age between 0 and 18 then
    if new.age <= 1 then new.age_group := 'infant';
    elsif new.age <= 4 then new.age_group := 'toddler';
    elsif new.age <= 12 then new.age_group := 'child';
    elsif new.age = 13 then new.age_group := 'teen_13';
    elsif new.age = 14 then new.age_group := 'teen_14';
    elsif new.age = 15 then new.age_group := 'teen_15';
    else new.age_group := 'teen_16_18';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_holiday_child_age_and_group() from public, anon, authenticated;
grant execute on function public.sync_holiday_child_age_and_group() to service_role;

drop trigger if exists trg_sync_holiday_child_age_and_group on public.holiday_children;
create trigger trg_sync_holiday_child_age_and_group
before insert or update on public.holiday_children
for each row execute function public.sync_holiday_child_age_and_group();

-- Reconcile holiday_children rows against Pacific service day
update public.holiday_children
set
  age = public.holiday_child_age(birthdate, age),
  age_group = case
    when public.holiday_child_age(birthdate, age) <= 1 then 'infant'
    when public.holiday_child_age(birthdate, age) <= 4 then 'toddler'
    when public.holiday_child_age(birthdate, age) <= 12 then 'child'
    when public.holiday_child_age(birthdate, age) = 13 then 'teen_13'
    when public.holiday_child_age(birthdate, age) = 14 then 'teen_14'
    when public.holiday_child_age(birthdate, age) = 15 then 'teen_15'
    else 'teen_16_18'
  end
where birthdate is not null
  and public.holiday_child_age(birthdate, age) between 0 and 18
  and (
    age is distinct from public.holiday_child_age(birthdate, age)
    or age_group is distinct from case
      when public.holiday_child_age(birthdate, age) <= 1 then 'infant'
      when public.holiday_child_age(birthdate, age) <= 4 then 'toddler'
      when public.holiday_child_age(birthdate, age) <= 12 then 'child'
      when public.holiday_child_age(birthdate, age) = 13 then 'teen_13'
      when public.holiday_child_age(birthdate, age) = 14 then 'teen_14'
      when public.holiday_child_age(birthdate, age) = 15 then 'teen_15'
      else 'teen_16_18'
    end
  );

-- Backfill teen_cards and grocery_cards on pending ('registered') registrations
-- whose children previously had stored age = 0 so 14-18 teens receive their card
-- allocation. Checked-in registrations are preserved as-is.
update public.holiday_registrations r
set
  grocery_cards = case when coalesce(stats.total_children, 0) > 0 then 1 else 0 end,
  teen_cards = coalesce(stats.teen_count, 0)
from (
  select
    c.registration_id,
    count(*)::integer as total_children,
    count(*) filter (where c.age between 14 and 18)::integer as teen_count
  from public.holiday_children c
  group by c.registration_id
) stats
where r.id = stats.registration_id
  and r.status = 'registered'
  and (
    r.teen_cards is distinct from coalesce(stats.teen_count, 0)
    or r.grocery_cards is distinct from (case when coalesce(stats.total_children, 0) > 0 then 1 else 0 end)
  );
