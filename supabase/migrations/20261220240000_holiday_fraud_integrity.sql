-- Holiday fraud integrity:
-- 1. Store fraud flags and review state atomically with the registration insert.
-- 2. Re-check same-year duplicate phone and shared child invariants under the
--    registration advisory lock so concurrent submissions cannot bypass them.
-- 3. Block check-in for registrations held for staff review.

create or replace function public.holiday_normalize_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(v_digits) = 11 and left(v_digits, 1) = '1' then
    v_digits := substr(v_digits, 2);
  end if;
  return left(v_digits, 10);
end;
$$;

revoke all on function public.holiday_normalize_phone(text) from public, anon, authenticated;
grant execute on function public.holiday_normalize_phone(text) to service_role;

drop function if exists public.register_holiday_family(text, text, text, text, text, text, text, jsonb);

create or replace function public.register_holiday_family(
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_time_slot text default null,
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb,
  p_review_status text default 'none',
  p_fraud_flags jsonb default '[]'::jsonb,
  p_staff text default null,
  p_block_duplicate_phone boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_year integer := public.current_holiday_event_year();
  c_max_per_slot constant integer := 16;
  v_assigned_slot text := trim(coalesce(p_time_slot, ''));
  v_slot_count integer;
  v_slots text[] := array[
    '09:00 AM - 09:20 AM',
    '09:20 AM - 09:40 AM',
    '09:40 AM - 10:00 AM',
    '10:00 AM - 10:20 AM',
    '10:20 AM - 10:40 AM',
    '10:40 AM - 11:00 AM',
    '11:00 AM - 11:20 AM',
    '11:20 AM - 11:40 AM',
    '11:40 AM - 12:00 PM',
    '12:00 PM - 12:20 PM',
    '12:20 PM - 12:40 PM',
    '12:40 PM - 01:00 PM',
    '01:00 PM - 01:20 PM',
    '01:20 PM - 01:40 PM',
    '01:40 PM - 02:00 PM'
  ];
  v_slot_item text;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_reg_id uuid;
  v_ticket_number integer;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
  v_review_status text := coalesce(nullif(trim(p_review_status), ''), 'none');
  v_fraud_flags jsonb := case
    when jsonb_typeof(p_fraud_flags) = 'array' then p_fraud_flags
    else '[]'::jsonb
  end;
  v_phone_key text := public.holiday_normalize_phone(p_phone);
  v_existing_review text;
  v_existing_ticket integer;
  v_child_key text;
  v_child_dob date;
  v_related_ticket integer;
begin
  if v_review_status not in ('none', 'needs_review', 'approved', 'rejected') then
    raise exception 'INVALID_REVIEW_STATUS' using errcode = '22023';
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
  if jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  if v_assigned_slot != '' and not (v_assigned_slot = any(v_slots)) then
    raise exception 'INVALID_TIME_SLOT' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('holiday_registration_' || v_event_year::text));

  -- Same-year duplicate phone check runs inside the year lock so concurrent
  -- submissions cannot both pass the application-level check.
  v_existing_ticket := null;
  v_existing_review := null;
  select hr.review_status, hr.ticket_number
  into v_existing_review, v_existing_ticket
  from public.holiday_registrations hr
  where hr.event_year = v_event_year
    and hr.status <> 'cancelled'
    and public.holiday_normalize_phone(hr.phone) = v_phone_key
  order by hr.ticket_number
  limit 1;

  if v_existing_ticket is not null then
    if p_block_duplicate_phone then
      return jsonb_build_object(
        'duplicatePhone', true,
        'existingReviewStatus', v_existing_review,
        'relatedTicketNumber', v_existing_ticket
      );
    end if;

    if not exists (
      select 1
      from jsonb_array_elements(v_fraud_flags) f
      where f->>'code' = 'duplicate_same_year_phone'
    ) then
      v_fraud_flags := v_fraud_flags || jsonb_build_array(jsonb_build_object(
        'code', 'duplicate_same_year_phone',
        'severity', 'high',
        'relatedTicketNumber', v_existing_ticket,
        'message', 'Phone number is already registered for this year under Ticket #' || v_existing_ticket || '.'
      ));
    end if;
  end if;

  -- Re-check shared children across families under the same lock.
  for v_child in select * from jsonb_array_elements(p_children) loop
    if nullif(trim(v_child->>'birthdate'), '') is not null then
      v_child_dob := (v_child->>'birthdate')::date;
      v_child_key := lower(regexp_replace(btrim(coalesce(v_child->>'name', '')), '\s+', ' ', 'g'));
      if v_child_key <> '' then
        v_related_ticket := null;
        select hr.ticket_number
        into v_related_ticket
        from public.holiday_children hc
        join public.holiday_registrations hr on hr.id = hc.registration_id
        where hr.event_year = v_event_year
          and hr.status <> 'cancelled'
          and hc.birthdate = v_child_dob
          and lower(regexp_replace(btrim(hc.name), '\s+', ' ', 'g')) = v_child_key
        order by hr.ticket_number
        limit 1;

        if v_related_ticket is not null and not exists (
          select 1
          from jsonb_array_elements(v_fraud_flags) f
          where f->>'code' = 'shared_child_across_families'
            and (f->>'relatedTicketNumber')::integer = v_related_ticket
        ) then
          v_fraud_flags := v_fraud_flags || jsonb_build_array(jsonb_build_object(
            'code', 'shared_child_across_families',
            'severity', 'high',
            'relatedTicketNumber', v_related_ticket,
            'message', trim(v_child->>'name') || ' (' || to_char(v_child_dob, 'MM/DD/YYYY') || ') is already registered under Ticket #' || v_related_ticket || '.'
          ));
        end if;
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_fraud_flags) > 0 and v_review_status = 'none' then
    v_review_status := 'needs_review';
  end if;

  if v_assigned_slot = '' then
    foreach v_slot_item in array v_slots loop
      select count(*)
      into v_slot_count
      from public.holiday_registrations
      where event_year = v_event_year
        and time_slot = v_slot_item
        and status != 'cancelled';

      if v_slot_count < c_max_per_slot then
        v_assigned_slot := v_slot_item;
        exit;
      end if;
    end loop;

    if v_assigned_slot = '' then
      raise exception 'ALL_SLOTS_FULL' using errcode = 'P0001';
    end if;
  else
    select count(*)
    into v_slot_count
    from public.holiday_registrations
    where event_year = v_event_year
      and time_slot = v_assigned_slot
      and status != 'cancelled';

    if v_slot_count >= c_max_per_slot then
      raise exception 'SLOT_FULL' using errcode = 'P0001';
    end if;
  end if;

  if jsonb_array_length(p_children) > 0 then
    v_grocery_cards := 1;
  end if;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );
    if v_child_age >= 15 and v_child_age <= 18 then
      v_teen_cards := v_teen_cards + 2;
    elsif v_child_age >= 13 and v_child_age <= 14 then
      v_teen_cards := v_teen_cards + 1;
    end if;
  end loop;

  insert into public.holiday_registrations (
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
    teen_cards,
    review_status,
    fraud_flags,
    reviewed_at,
    reviewed_by
  ) values (
    v_event_year,
    trim(p_parent_name),
    trim(p_phone),
    trim(p_city),
    coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    v_assigned_slot,
    coalesce(nullif(trim(p_language), ''), 'en'),
    'registered',
    v_grocery_cards,
    v_teen_cards,
    v_review_status,
    v_fraud_flags,
    case when v_review_status = 'approved' then now() else null end,
    case when v_review_status = 'approved' then nullif(trim(coalesce(p_staff, '')), '') else null end
  )
  returning id, ticket_number, created_at, updated_at
  into v_reg_id, v_ticket_number, v_created_at, v_updated_at;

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
    'eventYear', v_event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', v_assigned_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', 'registered',
    'reviewStatus', v_review_status,
    'fraudFlags', v_fraud_flags,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'children', v_inserted_children,
    'createdAt', v_created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.register_holiday_family(text, text, text, text, text, text, text, jsonb, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.register_holiday_family(text, text, text, text, text, text, text, jsonb, text, jsonb, text, boolean) to service_role;

drop function if exists public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb);

create or replace function public.create_holiday_waitlist_family(
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb,
  p_review_status text default 'none',
  p_fraud_flags jsonb default '[]'::jsonb,
  p_staff text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_year integer := public.current_holiday_event_year();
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
  v_review_status text := coalesce(nullif(trim(p_review_status), ''), 'none');
  v_fraud_flags jsonb := case
    when jsonb_typeof(p_fraud_flags) = 'array' then p_fraud_flags
    else '[]'::jsonb
  end;
begin
  if v_review_status not in ('none', 'needs_review', 'approved', 'rejected') then
    raise exception 'INVALID_REVIEW_STATUS' using errcode = '22023';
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
  if jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  if jsonb_array_length(v_fraud_flags) > 0 and v_review_status = 'none' then
    v_review_status := 'needs_review';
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
    teen_cards,
    review_status,
    fraud_flags,
    reviewed_at,
    reviewed_by
  ) values (
    v_ticket_number,
    v_event_year,
    trim(p_parent_name),
    trim(p_phone),
    trim(p_city),
    coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    c_waitlist_slot,
    coalesce(nullif(trim(p_language), ''), 'en'),
    'waitlisted',
    v_grocery_cards,
    v_teen_cards,
    v_review_status,
    v_fraud_flags,
    case when v_review_status = 'approved' then now() else null end,
    case when v_review_status = 'approved' then nullif(trim(coalesce(p_staff, '')), '') else null end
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
    'eventYear', v_event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', c_waitlist_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', 'waitlisted',
    'reviewStatus', v_review_status,
    'fraudFlags', v_fraud_flags,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'children', v_inserted_children,
    'createdAt', v_created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb, text, jsonb, text) to service_role;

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
  v_review_status text;
  v_reg_status text;
begin
  select hr.review_status, hr.status
  into v_review_status, v_reg_status
  from public.holiday_registrations hr
  where hr.id = p_id and hr.event_year = p_year
  for update;

  if not p_editing
    and v_review_status = 'needs_review'
    and v_reg_status in ('registered', 'waitlisted') then
    raise exception 'REGISTRATION_NEEDS_REVIEW' using errcode = 'P0001';
  end if;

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
