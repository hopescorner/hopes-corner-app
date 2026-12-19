begin;

update public.holiday_registrations
set grocery_cards = 0, teen_cards = 0
where status = 'waitlisted'
  and (grocery_cards <> 0 or teen_cards <> 0);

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

create or replace function public.update_holiday_family(
  p_registration_id uuid,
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
  v_reg record;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
  v_updated_at timestamptz;
begin
  if p_registration_id is null then
    raise exception 'REGISTRATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_parent_name is null or trim(p_parent_name) = '' then
    raise exception 'Parent/Guardian name is required' using errcode = '22023';
  end if;
  if p_phone is null or trim(p_phone) = '' then
    raise exception 'Phone number is required' using errcode = '22023';
  end if;
  if p_city is null or trim(p_city) = '' then
    raise exception 'City is required' using errcode = '22023';
  end if;
  if p_children is null or jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  select *
  into v_reg
  from public.holiday_registrations
  where id = p_registration_id
  for update;

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_reg.status not in ('registered', 'waitlisted') then
    raise exception 'ALREADY_CHECKED_IN' using errcode = 'P0001';
  end if;

  if v_reg.status <> 'waitlisted' and v_reg.time_slot <> 'Waitlist' then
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
  end if;

  update public.holiday_registrations
  set
    parent_name = trim(p_parent_name),
    phone = trim(p_phone),
    city = trim(p_city),
    housing_status = coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    income_range = coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    language = coalesce(nullif(trim(p_language), ''), 'en'),
    grocery_cards = v_grocery_cards,
    teen_cards = v_teen_cards,
    updated_at = now()
  where id = p_registration_id
  returning updated_at
  into v_updated_at;

  delete from public.holiday_children
  where registration_id = p_registration_id;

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
      p_registration_id,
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
      'registrationId', p_registration_id,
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
    'id', p_registration_id,
    'ticketNumber', v_reg.ticket_number,
    'eventYear', v_reg.event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', v_reg.time_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', v_reg.status,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'notes', v_reg.notes,
    'children', v_inserted_children,
    'createdAt', v_reg.created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.update_holiday_family(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.update_holiday_family(uuid, text, text, text, text, text, text, jsonb) to service_role;

create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[],
  p_grocery_brands text[] default null, p_teen_brands text[] default null,
  p_grocery_custom jsonb default null, p_teen_custom jsonb default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations
  set status = 'checked_in',
      grocery_cards = coalesce(p_grocery, case when time_slot = 'Waitlist' then 0 else 1 end),
      teen_cards = coalesce(p_teen, 0),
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
    if cardinality(p_grocery_numbers) > saved.grocery_cards or cardinality(p_teen_numbers) > saved.teen_cards then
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

commit;
