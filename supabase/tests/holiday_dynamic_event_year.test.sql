begin;
select plan(7);

create temp table seq_snapshot as
select last_value, is_called
from public.holiday_registrations_ticket_number_seq;

select is(
  public.current_holiday_event_year(),
  extract(year from (now() at time zone 'America/Los_Angeles'))::integer,
  'current_holiday_event_year matches Pacific calendar year'
);

insert into public.holiday_registrations (id, ticket_number, parent_name, phone, time_slot, status)
values
  ('30000000-0000-4000-8000-000000000001', 951, 'Default Year Family', '5550301', '09:00 AM - 09:20 AM', 'registered');

insert into public.holiday_registrations (id, ticket_number, event_year, parent_name, phone, time_slot, status)
values
  ('30000000-0000-4000-8000-000000000002', 952, public.current_holiday_event_year() - 1, 'Prior Year Family', '5550302', '09:00 AM - 09:20 AM', 'checked_in');

select is(
  (select event_year from public.holiday_registrations where id = '30000000-0000-4000-8000-000000000001'),
  public.current_holiday_event_year(),
  'holiday_registrations.event_year defaults to current Pacific year'
);

select is(
  (public.register_holiday_family(
    'Dynamic Family',
    '6505550303',
    'Mountain View',
    p_time_slot => '09:00 AM - 09:20 AM',
    p_children => '[{"name":"Dynamic Kid","age":7}]'
  )->>'eventYear')::integer,
  public.current_holiday_event_year(),
  'register_holiday_family writes current Pacific year'
);

select is(
  (public.create_holiday_waitlist_family(
    'Dynamic Waitlist',
    '6505550304',
    'Mountain View',
    p_children => '[{"name":"Waitlist Kid","age":5}]'
  )->>'eventYear')::integer,
  public.current_holiday_event_year(),
  'create_holiday_waitlist_family writes current Pacific year'
);

select is(
  (select booked_count from public.get_holiday_slot_capacities() where time_slot = '09:00 AM - 09:20 AM'),
  2::bigint,
  'get_holiday_slot_capacities defaults to current Pacific year and excludes prior year'
);

select public.reset_holiday_ticket_counter(true, 1);

select is(
  (select count(*) from public.holiday_registrations where event_year = public.current_holiday_event_year()),
  0::bigint,
  'reset_holiday_ticket_counter clears current Pacific year registrations'
);

select is(
  (select count(*) from public.holiday_registrations where id = '30000000-0000-4000-8000-000000000002'),
  1::bigint,
  'reset_holiday_ticket_counter preserves prior-year registrations'
);

select setval(
  'public.holiday_registrations_ticket_number_seq',
  (select last_value from seq_snapshot),
  (select is_called from seq_snapshot)
);

select * from finish();
rollback;
