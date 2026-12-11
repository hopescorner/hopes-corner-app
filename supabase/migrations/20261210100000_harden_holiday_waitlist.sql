-- Older previews could insert explicit tickets without advancing the sequence.
-- Hold inserts while advancing it past issued tickets, and preserve a higher counter.
begin;

lock table public.holiday_registrations in share row exclusive mode;

select setval('public.holiday_registrations_ticket_number_seq', latest.ticket_number, true)
from (select max(ticket_number) as ticket_number from public.holiday_registrations) as latest
where latest.ticket_number >= (select last_value from public.holiday_registrations_ticket_number_seq);

create or replace function public.get_holiday_slot_capacities(
  p_event_year integer default 2026
)
returns table (
  time_slot text,
  booked_count bigint
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    time_slot,
    count(*)::bigint as booked_count
  from public.holiday_registrations
  where event_year = coalesce(p_event_year, 2026)
    and status != 'cancelled'
    and status != 'waitlisted'
    and time_slot != 'Waitlist'
  group by time_slot;
$$;

revoke all on function public.get_holiday_slot_capacities(integer) from public, anon, authenticated;
grant execute on function public.get_holiday_slot_capacities(integer) to service_role;

create or replace function public.create_holiday_waitlist_family(
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_event_year constant integer := 2026;
  c_waitlist_slot constant text := 'Waitlist';
  c_waitlist_ticket_start constant integer := 241;
  v_ticket_number integer;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_reg_id uuid;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
begin
  if p_parent_name is null or trim(p_parent_name) = '' then
    raise exception 'Parent/Guardian name is required' using errcode = '22023';
  end if;
  if p_phone is null or trim(p_phone) = '' then
    raise exception 'Phone number is required' using errcode = '22023';
  end if;
  if p_city is null or trim(p_city) = '' then
    raise exception 'City is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  if jsonb_array_length(p_children) > 0 then
    v_grocery_cards := 1;
  end if;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );
    if v_child_age >= 14 and v_child_age <= 18 then
      v_teen_cards := v_teen_cards + 1;
    end if;
  end loop;

  -- The same sequence also backs the default for regular registrations.
  loop
    v_ticket_number := nextval('public.holiday_registrations_ticket_number_seq');
    exit when v_ticket_number >= c_waitlist_ticket_start;
  end loop;

  insert into public.holiday_registrations (
    ticket_number,
    event_year,
    parent_name,
    phone,
    city,
    housing_status,
    income_range,
    time_slot,
    language,
    status,
    grocery_cards,
    teen_cards
  ) values (
    v_ticket_number,
    c_event_year,
    trim(p_parent_name),
    trim(p_phone),
    trim(p_city),
    coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    c_waitlist_slot,
    coalesce(nullif(trim(p_language), ''), 'en'),
    'waitlisted',
    v_grocery_cards,
    v_teen_cards
  )
  returning id, created_at, updated_at
  into v_reg_id, v_created_at, v_updated_at;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_name := trim(v_child->>'name');
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );

    if v_child_name is null or v_child_name = '' then
      raise exception 'Child name is required' using errcode = '22023';
    end if;
    if v_child_age is null or v_child_age < 0 or v_child_age > 18 then
      raise exception 'Child age must be 18 or younger' using errcode = '22023';
    end if;

    if v_child_age <= 1 then v_child_group := 'infant';
    elsif v_child_age <= 4 then v_child_group := 'toddler';
    elsif v_child_age <= 12 then v_child_group := 'child';
    elsif v_child_age = 13 then v_child_group := 'teen_13';
    elsif v_child_age = 14 then v_child_group := 'teen_14';
    elsif v_child_age = 15 then v_child_group := 'teen_15';
    else v_child_group := 'teen_16_18';
    end if;

    insert into public.holiday_children (
      registration_id,
      name,
      birthdate,
      age,
      school,
      gender,
      age_group
    ) values (
      v_reg_id,
      v_child_name,
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      v_child_age,
      nullif(trim(v_child->>'school'), ''),
      nullif(trim(v_child->>'gender'), ''),
      v_child_group
    )
    returning id, name, birthdate, age, school, gender, age_group, created_at
    into v_child_record;

    v_inserted_children := v_inserted_children || jsonb_build_object(
      'id', v_child_record.id,
      'registrationId', v_reg_id,
      'name', v_child_record.name,
      'birthdate', v_child_record.birthdate,
      'age', v_child_record.age,
      'school', v_child_record.school,
      'gender', v_child_record.gender,
      'ageGroup', v_child_record.age_group,
      'createdAt', v_child_record.created_at
    );
  end loop;

  return jsonb_build_object(
    'id', v_reg_id,
    'ticketNumber', v_ticket_number,
    'eventYear', c_event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', c_waitlist_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', 'waitlisted',
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'children', v_inserted_children,
    'createdAt', v_created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb) to service_role;

commit;
