begin;
select plan(14);

insert into public.holiday_registrations(id, ticket_number, event_year, parent_name, phone, time_slot, status)
values
  ('20000000-0000-4000-8000-000000000001', 901, 2026, 'Default Family', '5550201', '09:00 AM - 09:20 AM', 'registered'),
  ('20000000-0000-4000-8000-000000000002', 902, 2026, 'Waitlist Family', '5550202', 'Waitlist', 'waitlisted'),
  ('20000000-0000-4000-8000-000000000003', 903, 2026, 'Checked In Family', '5550203', '09:20 AM - 09:40 AM', 'checked_in');

select is(
  (select review_status from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000001'),
  'none',
  'default review_status is none'
);

select is(
  (select fraud_flags from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000001'),
  '[]'::jsonb,
  'default fraud_flags is empty array'
);

update public.holiday_registrations
set review_status = 'needs_review',
    fraud_flags = '[{"code":"prior_year_birthdate_mismatch","severity":"high","message":"Mismatch"}]'::jsonb
where id in (
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000003'
);

select is(
  public.review_holiday_registration('20000000-0000-4000-8000-000000000001', 2026, 'approve', 'Staff Reviewer')->>'review_status',
  'approved',
  'approve sets review_status to approved'
);

select is(
  (select status || ':' || coalesce(reviewed_by, '') from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000001'),
  'registered:Staff Reviewer',
  'approve records reviewer and preserves registered status'
);

select ok(
  (select reviewed_at is not null from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000001'),
  'approve sets reviewed_at timestamp'
);

select is(
  public.review_holiday_registration('20000000-0000-4000-8000-000000000001', 2026, 'cancel', 'Staff Reviewer')->>'status',
  'cancelled',
  'cancel updates registered family to cancelled'
);

select is(
  (select review_status from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000001'),
  'rejected',
  'cancel sets review_status to rejected'
);

select is(
  public.review_holiday_registration('20000000-0000-4000-8000-000000000002', 2026, 'cancel', 'Staff Reviewer')->>'status',
  'cancelled',
  'cancel updates waitlisted family to cancelled'
);

select is(
  public.review_holiday_registration('20000000-0000-4000-8000-000000000003', 2026, 'cancel', 'Staff Reviewer'),
  null::jsonb,
  'cancel refuses checked_in family'
);

select is(
  (select status || ':' || review_status from public.holiday_registrations where id = '20000000-0000-4000-8000-000000000003'),
  'checked_in:needs_review',
  'failed cancel leaves checked_in row unchanged'
);

select throws_ok(
  $$select public.review_holiday_registration('20000000-0000-4000-8000-000000000003', 2026, 'delete', 'Staff Reviewer')$$,
  '22023',
  null,
  'invalid review action is rejected'
);

select throws_ok(
  $$update public.holiday_registrations set review_status = 'unknown' where id = '20000000-0000-4000-8000-000000000003'$$,
  '23514',
  null,
  'invalid review_status constraint is enforced'
);

select is(
  has_function_privilege('anon', 'public.review_holiday_registration(uuid, integer, text, text)', 'execute'),
  false,
  'anon cannot execute review_holiday_registration'
);

select is(
  has_function_privilege('authenticated', 'public.review_holiday_registration(uuid, integer, text, text)', 'execute'),
  false,
  'authenticated cannot execute review_holiday_registration'
);

select * from finish();
rollback;
