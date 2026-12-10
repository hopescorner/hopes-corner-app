begin;

select plan(13);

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
  2026,
  'Existing Family ' || n,
  '650555' || lpad(n::text, 4, '0'),
  'Mountain View',
  '09:00 AM - 09:20 AM',
  'registered'
from generate_series(1, 240) as n;

select is(
    (select count(*) from public.holiday_registrations where event_year = 2026 and status = 'registered'),
    240::bigint,
    'all normal holiday registration spots are occupied'
);

create temp table waitlist_result as
select public.create_holiday_waitlist_family(
  'Waitlist Family',
  '6505559999',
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
    (select sum(booked_count)::bigint from public.get_holiday_slot_capacities(2026)),
    240::bigint,
    'waitlist entry does not increase normal slot capacity'
);

select is(
    (select count(*) from public.get_holiday_slot_capacities(2026) where time_slot = 'Waitlist'),
    0::bigint,
    'waitlist pseudo-slot is absent from pending capacity counts'
);

create temp table updated_waitlist as
select public.update_holiday_family(
  (select payload->>'id' from waitlist_result)::uuid,
  'Edited Waitlist Family',
  '6505559998',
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
    (select sum(booked_count)::bigint from public.get_holiday_slot_capacities(2026) where time_slot <> 'Waitlist'),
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

select * from finish();

rollback;
