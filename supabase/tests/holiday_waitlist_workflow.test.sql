begin;

select plan(20);

-- Reset the disposable fixture sequence for both the fresh and migrated test runs.
select setval('public.holiday_registrations_ticket_number_seq', 1, false);

insert into public.holiday_registrations (
  ticket_number,
  event_year,
  parent_name,
  phone,
  city,
  time_slot,
  status
)
select
  n,
  public.current_holiday_event_year(),
  'Existing Family ' || n,
  '65055501' || lpad((n % 100)::text, 2, '0'),
  'Mountain View',
  to_char(time '09:00' + interval '20 minutes' * ((n - 1) / 16), 'HH12:MI AM')
    || ' - ' || to_char(time '09:00' + interval '20 minutes' * ((n - 1) / 16 + 1), 'HH12:MI AM'),
  'registered'
from generate_series(1, 240) as n;

select is(
    (select count(*) from public.holiday_registrations where event_year = public.current_holiday_event_year() and status = 'registered'),
    240::bigint,
    'all normal holiday registration spots are occupied'
);

create temp table waitlist_result as
select public.create_holiday_waitlist_family(
  'Waitlist Family',
  '6505550199',
  'Mountain View',
  'outside',
  '0_40k',
  'en',
  jsonb_build_array(jsonb_build_object(
    'name', 'Waitlist Child',
    'birthdate', '2011-04-01',
    'age', 15,
    'school', 'Mountain View High',
    'gender', ''
  ))
) as payload;

select is((payload->>'ticketNumber')::integer, 241, 'waitlist ticket starts immediately after 240')
from waitlist_result;

select ok(
    (payload->>'groceryCards')::integer = 0 and (payload->>'teenCards')::integer = 0,
    'waitlist family starts with zero guaranteed gift cards'
)
from waitlist_result;

select is(
    (select status from public.holiday_registrations where parent_name = 'Waitlist Family'),
    'waitlisted',
    'waitlist registration can be retrieved from the database'
);

select is(
    (select gender from public.holiday_children where name = 'Waitlist Child'),
    null,
    'blank optional child gender is stored as null'
);

select is(
    (select sum(booked_count)::bigint from public.get_holiday_slot_capacities(public.current_holiday_event_year())),
    240::bigint,
    'waitlist entry does not increase normal slot capacity'
);

select is(
    (select count(*) from public.get_holiday_slot_capacities(public.current_holiday_event_year()) where time_slot = 'Waitlist'),
    0::bigint,
    'waitlist pseudo-slot is absent from pending capacity counts'
);

create temp table updated_waitlist as
select public.update_holiday_family(
  (select payload->>'id' from waitlist_result)::uuid,
  'Edited Waitlist Family',
  '6505550198',
  'Mountain View',
  'outside',
  '0_40k',
  'en',
  jsonb_build_array(jsonb_build_object(
    'name', 'Edited Child',
    'birthdate', '2011-04-01',
    'age', 15,
    'school', 'Mountain View High',
    'gender', ''
  ))
) as payload;

select is(payload->>'status', 'waitlisted', 'waitlist family remains waitlisted after editing')
from updated_waitlist;

select ok(
    (payload->>'groceryCards')::integer = 0 and (payload->>'teenCards')::integer = 0,
    'editing a waitlist family keeps guaranteed gift cards at zero'
)
from updated_waitlist;

select is(
    (select parent_name from public.holiday_registrations where id = (select payload->>'id' from waitlist_result)::uuid),
    'Edited Waitlist Family',
    'edited waitlist details are persisted'
);

select is(
    (select gender from public.holiday_children where name = 'Edited Child'),
    null,
    'editing still accepts a blank optional gender'
);

update public.holiday_registrations
set status = 'checked_in'
where id = (select payload->>'id' from waitlist_result)::uuid;

select is(
    (select status from public.holiday_registrations where id = (select payload->>'id' from waitlist_result)::uuid),
    'checked_in',
    'waitlist registration can be checked in'
);

select is(
    (select sum(booked_count)::bigint from public.get_holiday_slot_capacities(public.current_holiday_event_year())),
    240::bigint,
    'checking in waitlist family does not consume an existing arrival slot'
);

update public.holiday_registrations
set status = case when time_slot = 'Waitlist' then 'waitlisted' else 'registered' end
where id = (select payload->>'id' from waitlist_result)::uuid;

delete from public.holiday_registrations
where id = (select payload->>'id' from waitlist_result)::uuid;

select is(
    (select count(*) from public.holiday_registrations where id = (select payload->>'id' from waitlist_result)::uuid),
    0::bigint,
    'waitlist registration can be removed'
);

select is(
    (select count(*) from public.holiday_children where name = 'Edited Child'),
    0::bigint,
    'removing waitlist registration cascades to children'
);

create temp table next_waitlist as
select public.create_holiday_waitlist_family(
  'Next Family', '6505550197', 'Mountain View',
  p_children => '[{"name":"Next Child","age":8}]'
) as payload;

select is((payload->>'ticketNumber')::integer, 242, 'a removed waitlist ticket is never reissued')
from next_waitlist;

delete from public.holiday_registrations where ticket_number = 17;

select is(
  (public.register_holiday_family(
    'Regular Family', '6505550196', 'Mountain View',
    p_time_slot => '09:20 AM - 09:40 AM',
    p_children => '[{"name":"Regular Child","age":8}]'
  )->>'ticketNumber')::integer,
  243,
  'normal registrations share the waitlist ticket sequence'
);

select throws_ok(
  format(
    'select public.update_holiday_family(%L, %L, %L, %L, p_children => %L)',
    (select payload->>'id' from next_waitlist),
    'Edited Parent', '6505550197', 'Mountain View',
    '[{"name":"Replacement Child","age":8},{"name":"","age":7}]'
  ),
  '22023',
  'Child name is required',
  'an invalid replacement child aborts the edit'
);

select is(
  (select parent_name from public.holiday_registrations where id = (select payload->>'id' from next_waitlist)::uuid),
  'Next Family',
  'a failed edit preserves the original parent information'
);

select results_eq(
  format('select name from public.holiday_children where registration_id = %L', (select payload->>'id' from next_waitlist)),
  array['Next Child'],
  'a failed edit preserves the original child list'
);

select * from finish();

rollback;
