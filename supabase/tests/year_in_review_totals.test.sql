begin;
select plan(9);

insert into public.guests (id, external_id, first_name, last_name, full_name, housing_status, age_group, gender, location)
values
  ('00000000-0000-0000-0000-00000000e001'::uuid, 'YIR1', 'Review', 'One', 'Review One', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View'),
  ('00000000-0000-0000-0000-00000000e002'::uuid, 'YIR2', 'Review', 'Two', 'Review Two', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View'),
  ('00000000-0000-0000-0000-00000000e003'::uuid, 'YIR3', 'Review', 'Three', 'Review Three', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View');

insert into public.meal_attendance (guest_id, meal_type, quantity, served_on)
values
  ('00000000-0000-0000-0000-00000000e001', 'guest', 2, '2031-03-03'),
  ('00000000-0000-0000-0000-00000000e001', 'extra', 1, '2031-03-04'),
  ('00000000-0000-0000-0000-00000000e001', 'lunch_bag', 2, '2031-03-03'),
  ('00000000-0000-0000-0000-00000000e002', 'guest', 2, '2031-12-30'),
  ('00000000-0000-0000-0000-00000000e002', 'guest', 2, '2030-12-31');

insert into public.guest_families (id, primary_guest_id)
values ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000e003');

insert into public.family_meal_distributions (family_id, meals_per_member, member_count_snapshot, served_on)
values ('00000000-0000-0000-0000-00000000f001', 2, 3, '2031-06-10');

insert into public.shower_reservations (guest_id, scheduled_for, scheduled_time, status)
values
  ('00000000-0000-0000-0000-00000000e001', '2031-04-05', '08:00', 'done'),
  ('00000000-0000-0000-0000-00000000e002', '2031-04-06', '08:00', 'done'),
  ('00000000-0000-0000-0000-00000000e003', '2031-04-07', '08:00', 'cancelled'),
  ('00000000-0000-0000-0000-00000000e001', '2031-04-08', '08:00', 'booked'),
  ('00000000-0000-0000-0000-00000000e002', '2031-12-30', '08:00', 'done');

insert into public.laundry_bookings (guest_id, scheduled_for, laundry_type, status)
values
  ('00000000-0000-0000-0000-00000000e001', '2031-05-05', 'offsite', 'picked_up'),
  ('00000000-0000-0000-0000-00000000e001', '2031-05-12', 'offsite', 'done'),
  ('00000000-0000-0000-0000-00000000e002', '2031-05-06', 'offsite', 'cancelled'),
  ('00000000-0000-0000-0000-00000000e002', '2031-05-07', 'offsite', 'waiting');

insert into public.bicycle_repairs (guest_id, requested_at, repair_types, status)
values
  ('00000000-0000-0000-0000-00000000e001', '2031-02-10T18:00:00Z', array['flat'], 'done'),
  ('00000000-0000-0000-0000-00000000e002', '2031-12-28T07:00:00Z', array['flat'], 'done'),
  ('00000000-0000-0000-0000-00000000e003', '2031-12-28T09:00:00Z', array['flat'], 'done'),
  ('00000000-0000-0000-0000-00000000e001', '2031-06-01T18:00:00Z', array['flat'], 'pending');

select is(
  (select meals_served from public.get_year_in_review_totals(2031, '2031-12-27')),
  9::bigint,
  'meals served sums quantities plus family meals and excludes lunch bags and out-of-range dates'
);

select is(
  (select lunch_bags from public.get_year_in_review_totals(2031, '2031-12-27')),
  2::bigint,
  'lunch bags are summed separately'
);

select is(
  (select showers_given from public.get_year_in_review_totals(2031, '2031-12-27')),
  2::bigint,
  'only completed showers in the date range are counted'
);

select is(
  (select laundry_loads from public.get_year_in_review_totals(2031, '2031-12-27')),
  2::bigint,
  'only completed laundry statuses in the date range are counted'
);

select is(
  (select bikes_repaired from public.get_year_in_review_totals(2031, '2031-12-27')),
  2::bigint,
  'only done bike repairs are counted using Pacific calendar dates'
);

select throws_ok(
  $$select * from public.get_year_in_review_totals(1999, '2031-12-27')$$,
  '22023',
  'Invalid year',
  'rejects invalid year input'
);

select ok(
  has_function_privilege('service_role', 'public.get_year_in_review_totals(integer, date)', 'execute'),
  'service_role can execute year-in-review totals'
);
select ok(
  not has_function_privilege('anon', 'public.get_year_in_review_totals(integer, date)', 'execute'),
  'anon cannot execute year-in-review totals'
);
select ok(
  not has_function_privilege('authenticated', 'public.get_year_in_review_totals(integer, date)', 'execute'),
  'authenticated clients cannot call year-in-review totals directly'
);

select * from finish();
rollback;